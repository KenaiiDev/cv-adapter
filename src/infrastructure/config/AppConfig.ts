export interface AIProviderConfig {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export interface AppConfig {
  activeProvider: string;
  providers: {
    groq: AIProviderConfig;
    gemini: AIProviderConfig;
    openai: AIProviderConfig;
    anthropic: AIProviderConfig;
    ollama: AIProviderConfig;
  };
}

type Environment = Record<string, string | undefined>;

function read(env: Environment, name: string): string | undefined {
  return env[name] || undefined;
}

/** Maps environment variables to application configuration. Only the entry point calls it. */
export function loadConfig(env: Environment): AppConfig {
  const apiKey = read(env, 'AI_API_KEY');

  return {
    activeProvider: read(env, 'ACTIVE_PROVIDER') ?? 'groq',
    providers: {
      groq: { apiKey, model: read(env, 'GROQ_MODEL') },
      gemini: { apiKey, model: read(env, 'GEMINI_MODEL') },
      openai: { apiKey, model: read(env, 'OPENAI_MODEL') },
      anthropic: { apiKey, model: read(env, 'ANTHROPIC_MODEL') },
      ollama: { model: read(env, 'OLLAMA_MODEL'), baseUrl: read(env, 'OLLAMA_BASE_URL') },
    },
  };
}
