// Use bundled pdf.js with Uint8Array wrapper for Node 24 compatibility
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PDFJS = require('pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js');
PDFJS.disableWorker = true;
import { prisma } from '../lib/prisma';
import { roundMoney } from './financeEngine';

export interface ParsedCandidateTransaction {
  occurredAt: Date;
  description: string;
  amount: number;
  direction: 'debit' | 'credit';
  category: string;
  confidence: number;
  isDuplicate: boolean;
  duplicateReason: string | null;
  rawLine: string;
}

export interface StatementParseResult {
  pageCount: number;
  extractionMethod: 'pdf-text' | 'ocr-unavailable';
  candidates: ParsedCandidateTransaction[];
  warnings: string[];
}

const CATEGORY_RULES: Array<{ category: string; keywords: RegExp }> = [
  { category: 'Housing', keywords: /\b(rent|landlord|society|maintenance|lease|housing|apartment)\b/i },
  { category: 'Groceries', keywords: /\b(grocery|groceries|bigbasket|blinkit|zepto|instamart|dmart|supermarket|fresh|milk)\b/i },
  { category: 'Food & Dining', keywords: /\b(swiggy|zomato|restaurant|cafe|coffee|starbucks|mcdonald|dominos|pizza|dining|bakery)\b/i },
  { category: 'Transportation', keywords: /\b(uber|ola|rapido|metro|petrol|diesel|fuel|shell|hpcl|bpcl|irctc|flight|indigo|parking|toll)\b/i },
  { category: 'Utilities', keywords: /\b(electricity|bescom|tata power|water|gas|broadband|wifi|airtel|jio|vodafone|recharge|bill)\b/i },
  { category: 'Subscriptions', keywords: /\b(netflix|spotify|youtube|prime|hotstar|apple|icloud|google one|adobe|chatgpt|subscription|notion)\b/i },
  { category: 'Shopping', keywords: /\b(amazon|flipkart|myntra|ajio|nykaa|zara|uniqlo|mall|retail|store|decathlon)\b/i },
  { category: 'Healthcare', keywords: /\b(pharmacy|apollo|1mg|pharmeasy|hospital|clinic|doctor|medical|dental|health)\b/i },
  { category: 'Entertainment', keywords: /\b(bookmyshow|pvr|inox|cinema|movie|concert|game|steam|playstation)\b/i },
];

export function classifyDescription(description: string, direction: 'debit' | 'credit'): string {
  if (direction === 'credit') {
    if (/\b(salary|payroll|stipend|freelance|dividend|interest|credit)\b/i.test(description)) {
      return 'Income';
    }
    if (/\b(refund|reversal|cashback)\b/i.test(description)) {
      return 'Refund';
    }
    return 'Income';
  }

  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.test(description)) {
      return rule.category;
    }
  }
  return 'Other';
}

const MONTH_MAP: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

export function parseFlexibleDate(token: string): Date | null {
  const cleaned = token.trim();

  // YYYY-MM-DD
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(cleaned);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    const d = new Date(Date.UTC(year, month, day, 12, 0, 0));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(cleaned);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]) - 1;
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    if (month < 0 || month > 11 || day < 1 || day > 31) return null;
    const d = new Date(Date.UTC(year, month, day, 12, 0, 0));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // DD MMM YYYY or DD-MMM-YYYY
  m = /^(\d{1,2})[\s-]([A-Za-z]{3})[\s-](\d{2,4})$/.exec(cleaned);
  if (m) {
    const day = Number(m[1]);
    const month = MONTH_MAP[m[2].toLowerCase()];
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    if (month === undefined || day < 1 || day > 31) return null;
    const d = new Date(Date.UTC(year, month, day, 12, 0, 0));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  return null;
}

export function extractTransactionsFromText(text: string): Array<Omit<ParsedCandidateTransaction, 'isDuplicate' | 'duplicateReason'>> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 10);

  const dateStartRegex = /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[\s-][A-Za-z]{3}[\s-]\d{2,4})\b\s+(.+)$/;
  const amountRegex = /(?:₹|INR|USD|\$)?\s*([+-]?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|[+-]?\d+(?:\.\d{1,2})?)\s*(CR|DR|Cr|Dr)?/g;

  const results: Array<Omit<ParsedCandidateTransaction, 'isDuplicate' | 'duplicateReason'>> = [];

  for (const line of lines) {
    // Skip obvious header/summary lines
    if (/^(date|opening balance|closing balance|statement period|page \d+|total)/i.test(line)) {
      continue;
    }

    const match = dateStartRegex.exec(line);
    if (!match) continue;

    const occurredAt = parseFlexibleDate(match[1]);
    if (!occurredAt) continue;

    const rest = match[2];
    const amountMatches = Array.from(rest.matchAll(amountRegex)).filter((am) => {
      const rawNum = am[1].replace(/,/g, '');
      const val = Math.abs(Number(rawNum));
      return Number.isFinite(val) && val > 0 && val < 100_000_000;
    });

    if (amountMatches.length === 0) continue;

    // If there are multiple numbers on a bank line (e.g. amount + running balance), the transaction amount is typically the first or second-to-last monetary token
    const chosen =
      amountMatches.length >= 2 ? amountMatches[amountMatches.length - 2] : amountMatches[0];
    const rawNumberStr = chosen[1].replace(/,/g, '');
    const numericVal = Number(rawNumberStr);
    const amount = roundMoney(Math.abs(numericVal));
    if (amount <= 0) continue;

    const drCrTag = (chosen[2] ?? '').toLowerCase();
    let direction: 'debit' | 'credit' = 'debit';
    let confidence = 0.72;

    if (drCrTag === 'cr' || rawNumberStr.startsWith('+') || /\b(salary|credit|cr|deposit|refund|interest|received)\b/i.test(rest)) {
      direction = 'credit';
      confidence += 0.14;
    } else if (drCrTag === 'dr' || rawNumberStr.startsWith('-') || /\b(debit|dr|upi|pos|atm|paid|purchase|withdrawal)\b/i.test(rest)) {
      direction = 'debit';
      confidence += 0.14;
    }

    // Clean description by stripping trailing amounts and balance columns
    const firstAmountIndex = rest.indexOf(chosen[0]);
    let description = (firstAmountIndex > 2 ? rest.slice(0, firstAmountIndex) : rest)
      .replace(/\b(CR|DR|Cr|Dr)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (description.length < 2) {
      description = 'Bank Statement Entry';
      confidence -= 0.15;
    } else if (description.length >= 6) {
      confidence += 0.06;
    }

    const category = classifyDescription(description, direction);
    if (category !== 'Other') {
      confidence += 0.04;
    }

    results.push({
      occurredAt,
      description: description.slice(0, 120),
      amount,
      direction,
      category,
      confidence: Math.min(0.96, Math.max(0.4, Number(confidence.toFixed(2)))),
      rawLine: line.slice(0, 200),
    });
  }

  return results;
}

export async function parsePdfStatementBuffer(
  userId: string,
  buffer: Buffer
): Promise<StatementParseResult> {
  // Validate PDF magic header
  if (buffer.length < 5 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('The selected file is not a valid PDF document.');
  }

  let numPages = 0;
  let extractedText = '';
  try {
    const doc = await PDFJS.getDocument({ data: new Uint8Array(buffer) });
    numPages = doc.numPages ?? 0;
    for (let i = 1; i <= numPages; i++) {
      const page = await doc.getPage(i);
      const textContent = await page.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });
      let lastY: number | undefined;
      let pageText = '';
      for (const item of textContent.items as Array<{ str: string; transform: number[] }>) {
        const y = item.transform?.[5];
        if (lastY === undefined || Math.abs(lastY - y) < 1.5) {
          pageText += (pageText && !pageText.endsWith(' ') ? ' ' : '') + item.str;
        } else {
          pageText += '\n' + item.str;
        }
        lastY = y;
      }
      extractedText += '\n' + pageText;
    }
    doc.destroy();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/password|encrypt/i.test(msg)) {
      throw new Error('This PDF is password-protected. Please upload an unlocked bank statement PDF.');
    }
    throw new Error('Unable to read this PDF file. It may be corrupted or use an unsupported encoding.');
  }

  const text = extractedText.trim();
  const warnings: string[] = [];

  if (text.length < 30) {
    return {
      pageCount: numPages,
      extractionMethod: 'ocr-unavailable',
      candidates: [],
      warnings: [
        'This PDF appears to be a scanned image with no selectable text. Automated OCR is not configured on this server; please export a digital text PDF from your bank or add transactions manually.',
      ],
    };
  }

  const rawCandidates = extractTransactionsFromText(text);
  if (rawCandidates.length === 0) {
    warnings.push(
      'Text was extracted from the PDF, but no standard date + amount transaction rows matched. You can still add transactions manually.'
    );
  }

  // Duplicate detection against user's existing transactions
  const existingTxs = await prisma.transaction.findMany({
    where: { userId },
    select: { id: true, occurredAt: true, amount: true, description: true },
  });

  const candidates: ParsedCandidateTransaction[] = rawCandidates.map((cand) => {
    const match = existingTxs.find((ex) => {
      const dayDiff = Math.abs(ex.occurredAt.getTime() - cand.occurredAt.getTime()) / (1000 * 60 * 60 * 24);
      const sameAmount = Math.abs(ex.amount - cand.amount) < 0.01;
      const exDesc = ex.description.toLowerCase();
      const candDesc = cand.description.toLowerCase();
      const similarDesc =
        exDesc.includes(candDesc.slice(0, 6)) || candDesc.includes(exDesc.slice(0, 6));
      return dayDiff <= 1.5 && sameAmount && similarDesc;
    });

    return {
      ...cand,
      isDuplicate: Boolean(match),
      duplicateReason: match
        ? `Matches existing transaction "${match.description}" for ${cand.amount}`
        : null,
    };
  });

  return {
    pageCount: numPages || 1,
    extractionMethod: 'pdf-text',
    candidates,
    warnings,
  };
}
