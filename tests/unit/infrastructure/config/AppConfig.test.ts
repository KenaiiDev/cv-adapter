import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../../src/infrastructure/config/AppConfig.ts';

describe('loadConfig', () => {
  it('maps environment variables to the application configuration', () => {
    const config = loadConfig({
      ACTIVE_PROVIDER: 'anthropic',
      AI_API_KEY: 'secret',
      GROQ_MODEL: 'groq-model',
      GEMINI_MODEL: 'gemini-model',
      OPENAI_MODEL: 'openai-model',
      ANTHROPIC_MODEL: 'anthropic-model',
      OLLAMA_MODEL: 'ollama-model',
      OLLAMA_BASE_URL: 'http://ollama.internal:11434',
    });

    expect(config).toEqual({
      activeProvider: 'anthropic',
      providers: {
        groq: { apiKey: 'secret', model: 'groq-model' },
        gemini: { apiKey: 'secret', model: 'gemini-model' },
        openai: { apiKey: 'secret', model: 'openai-model' },
        anthropic: { apiKey: 'secret', model: 'anthropic-model' },
        ollama: { model: 'ollama-model', baseUrl: 'http://ollama.internal:11434' },
      },
    });
  });

  it('defaults to groq and treats empty variables as unset', () => {
    const config = loadConfig({ ACTIVE_PROVIDER: '', AI_API_KEY: '', GROQ_MODEL: '' });

    expect(config.activeProvider).toBe('groq');
    expect(config.providers.groq).toEqual({ apiKey: undefined, model: undefined });
  });
});
