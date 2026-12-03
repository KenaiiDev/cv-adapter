import type { IAIProvider } from '../../interfaces/IAIProvider.js';
import type { IProfileExtractor } from '../../interfaces/IProfileExtractor.js';
import type { AppConfig } from '../config/AppConfig.js';
import { DomainError } from '../../domain/errors/DomainError.js';
import { GroqAI } from './GroqAI.js';
import { GeminiAI } from './GeminiAI.js';
import { OpenAIProvider } from './OpenAI.js';
import { AnthropicAI } from './AnthropicAI.js';
import { OllamaAI } from './OllamaAI.js';

export function createAIProvider(config: AppConfig): IAIProvider & IProfileExtractor {
  const { providers } = config;

  switch (config.activeProvider) {
    case 'groq':
      return new GroqAI(providers.groq);
    case 'gemini':
      return new GeminiAI(providers.gemini);
    case 'openai':
      return new OpenAIProvider(providers.openai);
    case 'anthropic':
      return new AnthropicAI(providers.anthropic);
    case 'ollama':
      return new OllamaAI(providers.ollama);
    default:
      throw new DomainError(
        `Unknown provider: ${config.activeProvider}`,
        'AI_ERROR',
        'Set ACTIVE_PROVIDER to: groq, gemini, openai, anthropic, or ollama',
      );
  }
}
