import { NextFunction, Response, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { roundMoney } from '../services/financeEngine';
import { parsePdfStatementBuffer } from '../services/statementParser';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf' || file.mimetype === 'application/x-pdf';
    const isPdfExt = file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdfMime && !isPdfExt) {
      cb(new AppError('Only PDF bank statements are supported.', 400, 'INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const statements = await prisma.uploadedStatement.findMany({
      where: { userId: req.userId! },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { importedTransactions: true } },
      },
    });
    res.json({ statements });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/upload',
  requireAuth,
  upload.single('statement'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        throw new AppError('Please select a PDF bank statement to upload.', 400, 'FILE_REQUIRED');
      }

      const statement = await prisma.uploadedStatement.create({
        data: {
          userId: req.userId!,
          fileName: req.file.originalname.slice(0, 140),
          fileSize: req.file.size,
          mimeType: req.file.mimetype || 'application/pdf',
          status: 'processing',
        },
      });

      try {
        const parsed = await parsePdfStatementBuffer(req.userId!, req.file.buffer);

        if (parsed.candidates.length > 0) {
          await prisma.importedTransaction.createMany({
            data: parsed.candidates.map((c) => ({
              statementId: statement.id,
              userId: req.userId!,
              occurredAt: c.occurredAt,
              description: c.description,
              amount: c.amount,
              direction: c.direction,
              category: c.category,
              confidence: c.confidence,
              isDuplicate: c.isDuplicate,
              duplicateReason: c.duplicateReason,
              status: c.isDuplicate ? 'rejected' : 'pending',
              rawLine: c.rawLine,
            })),
          });
        }

        const updated = await prisma.uploadedStatement.update({
          where: { id: statement.id },
          data: {
            status: parsed.candidates.length > 0 ? 'ready_for_review' : 'failed',
            pageCount: parsed.pageCount,
            extractionMethod: parsed.extractionMethod,
            errorMessage: parsed.warnings.length > 0 ? parsed.warnings.join(' ') : null,
            summaryJson: JSON.stringify({
              extractedCount: parsed.candidates.length,
              duplicateCount: parsed.candidates.filter((c) => c.isDuplicate).length,
              warnings: parsed.warnings,
            }),
          },
          include: {
            importedTransactions: {
              orderBy: { occurredAt: 'desc' },
            },
          },
        });

        res.status(201).json({ statement: updated, warnings: parsed.warnings });
      } catch (parseErr) {
        const message = parseErr instanceof Error ? parseErr.message : 'PDF extraction failed.';
        const failed = await prisma.uploadedStatement.update({
          where: { id: statement.id },
          data: {
            status: 'failed',
            errorMessage: message,
          },
        });
        res.status(422).json({
          error: {
            code: 'STATEMENT_PARSE_FAILED',
            message,
          },
          statement: failed,
        });
      }
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const statement = await prisma.uploadedStatement.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
      include: {
        importedTransactions: { orderBy: { occurredAt: 'desc' } },
      },
    });
    if (!statement) {
      throw new AppError('Statement not found.', 404, 'NOT_FOUND');
    }
    res.json({ statement });
  } catch (err) {
    next(err);
  }
});

const patchRowSchema = z.object({
  description: z.string().trim().min(1).max(140).optional(),
  amount: z.coerce.number().positive().optional(),
  direction: z.enum(['debit', 'credit']).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  occurredAt: z.string().optional(),
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
});

router.patch(
  '/:id/items/:itemId',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const existing = await prisma.importedTransaction.findFirst({
        where: {
          id: String(req.params.itemId),
          statementId: String(req.params.id),
          userId: req.userId!,
        },
      });
      if (!existing) {
        throw new AppError('Imported row not found.', 404, 'NOT_FOUND');
      }

      const body = patchRowSchema.parse(req.body);
      const updated = await prisma.importedTransaction.update({
        where: { id: existing.id },
        data: {
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.amount !== undefined ? { amount: roundMoney(body.amount) } : {}),
          ...(body.direction !== undefined ? { direction: body.direction } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.occurredAt !== undefined ? { occurredAt: new Date(body.occurredAt) } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
        },
      });
      res.json({ item: updated });
    } catch (err) {
      next(err);
    }
  }
);

const confirmSchema = z.object({
  approvedItemIds: z.array(z.string()).optional(),
});

router.post(
  '/:id/confirm',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const statement = await prisma.uploadedStatement.findFirst({
        where: { id: String(req.params.id), userId: req.userId! },
        include: { importedTransactions: true },
      });
      if (!statement) {
        throw new AppError('Statement not found.', 404, 'NOT_FOUND');
      }
      if (statement.status === 'confirmed') {
        throw new AppError('This statement has already been confirmed.', 400, 'ALREADY_CONFIRMED');
      }

      const body = confirmSchema.parse(req.body ?? {});
      const selectedIds = body.approvedItemIds
        ? new Set(body.approvedItemIds)
        : null;

      const toImport = statement.importedTransactions.filter((row) => {
        if (selectedIds) return selectedIds.has(row.id);
        return row.status !== 'rejected';
      });

      if (toImport.length === 0) {
        throw new AppError('Select at least one transaction to import.', 400, 'NO_ITEMS_SELECTED');
      }

      const createdTransactions = await prisma.$transaction(async (tx) => {
        const created = [];
        for (const row of toImport) {
          const t = await tx.transaction.create({
            data: {
              userId: req.userId!,
              type: row.direction === 'credit' ? 'income' : 'expense',
              amount: roundMoney(row.amount),
              category: row.category,
              description: row.description,
              occurredAt: row.occurredAt,
              sourceType: 'statement',
              statementId: statement.id,
              confidence: row.confidence,
            },
          });
          created.push(t);
        }

        await tx.importedTransaction.updateMany({
          where: {
            statementId: statement.id,
            id: { in: toImport.map((r) => r.id) },
          },
          data: { status: 'approved' },
        });

        await tx.uploadedStatement.update({
          where: { id: statement.id },
          data: { status: 'confirmed' },
        });

        return created;
      });

      res.json({
        importedCount: createdTransactions.length,
        transactions: createdTransactions,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
