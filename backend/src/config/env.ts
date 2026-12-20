import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const DEV_JWT_FALLBACK = 'nemo-dev-local-jwt-secret-change-in-prod';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1).default('file:./dev.db'),
  JWT_SECRET: z.string().min(8).default(DEV_JWT_FALLBACK),
  JWT_EXPIRES_IN: z.string().default('7d'),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  OPENROUTER_MODEL: z.string().default('google/gemini-2.0-flash-001'),
  OPENROUTER_SITE_URL: z.string().default('https://nemo-ai.local'),
  OPENROUTER_APP_NAME: z.string().default('Nemo AI'),
  CORS_ORIGIN: z.string().default('*'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid backend environment configuration');
}

if (parsed.data.NODE_ENV === 'production') {
  if (parsed.data.DATABASE_URL.startsWith('file:')) {
    throw new Error('Production DATABASE_URL must be a PostgreSQL connection string, not SQLite.');
  }
  if (parsed.data.JWT_SECRET === DEV_JWT_FALLBACK || parsed.data.JWT_SECRET.length < 16) {
    throw new Error('Production JWT_SECRET must be set to a strong secret (min 16 characters).');
  }
}

export const env = parsed.data;

export function isAiConfigured(): boolean {
  return Boolean(env.OPENROUTER_API_KEY && env.OPENROUTER_API_KEY.trim().length > 0);
}
