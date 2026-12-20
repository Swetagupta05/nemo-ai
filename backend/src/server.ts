import { createApp } from './app';
import { env, isAiConfigured } from './config/env';

const app = createApp();

app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`Nemo AI backend listening on http://localhost:${env.PORT}`);
  console.log(
    `AI mode: ${isAiConfigured() ? `OpenRouter (${env.OPENROUTER_MODEL})` : 'Deterministic fallback (set OPENROUTER_API_KEY to enable LLM)'}`
  );
});
