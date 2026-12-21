import { createApp } from './app';
import { env, isAiConfigured } from './config/env';
import { prisma } from './lib/prisma';

async function ensurePostgresCompatibility(): Promise<void> {
  if (!env.DATABASE_URL.startsWith('postgres')) {
    return;
  }
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "RevokedToken" (
        "id" TEXT NOT NULL,
        "tokenHash" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "revokedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "RevokedToken_pkey" PRIMARY KEY ("id")
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "RevokedToken_tokenHash_key"
      ON "RevokedToken"("tokenHash");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "RevokedToken_expiresAt_idx"
      ON "RevokedToken"("expiresAt");
    `);
    console.log('Verified PostgreSQL RevokedToken table.');
  } catch (err) {
    console.warn(
      'Unable to run startup RevokedToken table check:',
      err instanceof Error ? err.message : 'Unknown database error'
    );
  }
}

async function startServer(): Promise<void> {
  await ensurePostgresCompatibility();
  const app = createApp();
  app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`Nemo AI backend listening on http://localhost:${env.PORT}`);
    console.log(
      `AI mode: ${isAiConfigured() ? `OpenRouter (${env.OPENROUTER_MODEL})` : 'Deterministic fallback (set OPENROUTER_API_KEY to enable LLM)'}`
    );
  });
}

void startServer();
