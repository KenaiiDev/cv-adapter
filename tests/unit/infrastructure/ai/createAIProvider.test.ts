import { describe, expect, it } from 'vitest';
import { createAIProvider } from '../../../../src/infrastructure/ai/createAIProvider.ts';
import { loadConfig } from '../../../../src/infrastructure/config/AppConfig.ts';
import { BaseAIProvider } from '../../../../src/infrastructure/ai/base.ts';
import { GroqAI } from '../../../../src/infrastructure/ai/GroqAI.ts';
import { GeminiAI } from '../../../../src/infrastructure/ai/GeminiAI.ts';
import { OpenAIProvider } from '../../../../src/infrastructure/ai/OpenAI.ts';
import { AnthropicAI } from '../../../../src/infrastructure/ai/AnthropicAI.ts';
import { OllamaAI } from '../../../../src/infrastructure/ai/OllamaAI.ts';

describe('createAIProvider', () => {
  it.each([
    ['groq', GroqAI],
    ['gemini', GeminiAI],
    ['openai', OpenAIProvider],
    ['anthropic', AnthropicAI],
    ['ollama', OllamaAI],
  ])('creates the %s provider with its configured model', (activeProvider, ProviderClass) => {
    const config = loadConfig({ ACTIVE_PROVIDER: activeProvider, [`${activeProvider.toUpperCase()}_MODEL`]: 'configured-model' });

    const provider = createAIProvider(config);

    expect(provider).toBeInstanceOf(ProviderClass);
    expect((provider as BaseAIProvider).getModel()).toBe('configured-model');
  });

  it('rejects an unknown provider with the supported list', () => {
    expect(() => createAIProvider(loadConfig({ ACTIVE_PROVIDER: 'mistral' }))).toThrow(
      expect.objectContaining({
        code: 'AI_ERROR',
        message: 'Unknown provider: mistral',
        suggestion: 'Set ACTIVE_PROVIDER to: groq, gemini, openai, anthropic, or ollama',
      }),
    );
  });
});
