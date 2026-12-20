import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env, isAiConfigured } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import aiRoutes from './routes/ai';
import authRoutes from './routes/auth';
import budgetRoutes from './routes/budgets';
import conversationRoutes from './routes/conversations';
import dashboardRoutes from './routes/dashboard';
import incomeRoutes from './routes/income';
import notificationRoutes from './routes/notifications';
import { financialProfileRouter, profileRouter } from './routes/profile';
import savingsRoutes from './routes/savings';
import statementRoutes from './routes/statements';
import transactionRoutes from './routes/transactions';

export function createApp() {
  const app = express();

  // Trust Render / reverse-proxy X-Forwarded-For headers for accurate rate limiting
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'nemo-ai-backend',
      aiConfigured: isAiConfigured(),
      aiModel: isAiConfigured() ? env.OPENROUTER_MODEL : 'deterministic-fallback',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRouter);
  app.use('/api/financial-profile', financialProfileRouter);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/income', incomeRoutes);
  app.use('/api/transactions', transactionRoutes);
  app.use('/api/budgets', budgetRoutes);
  app.use('/api/savings-goals', savingsRoutes);
  app.use('/api/statements', statementRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/notifications', notificationRoutes);

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Endpoint not found.',
      },
    });
  });

  app.use(errorHandler);
  return app;
}
