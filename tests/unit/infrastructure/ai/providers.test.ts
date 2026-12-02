import { describe, it, expect, vi, afterEach } from 'vitest';
import { GroqAI } from '../../../../src/infrastructure/ai/GroqAI.ts';
import { GeminiAI } from '../../../../src/infrastructure/ai/GeminiAI.ts';
import { OpenAIProvider } from '../../../../src/infrastructure/ai/OpenAI.ts';
import { AnthropicAI } from '../../../../src/infrastructure/ai/AnthropicAI.ts';
import { OllamaAI } from '../../../../src/infrastructure/ai/OllamaAI.ts';
import type { BaseAIProvider } from '../../../../src/infrastructure/ai/base.ts';
import type { AIProviderConfig } from '../../../../src/infrastructure/config/AppConfig.ts';
import { DomainError } from '../../../../src/domain/errors/DomainError.ts';
import { createMockProfile } from '../../../helpers/mockData.ts';

const providers: Array<{
  name: string;
  label: string;
  envVar: string;
  defaultModel: string;
  create: (config?: AIProviderConfig) => BaseAIProvider;
}> = [
  { name: 'GroqAI', label: 'Groq', envVar: 'GROQ_MODEL', defaultModel: 'openai/gpt-oss-120b', create: config => new GroqAI(config) },
  { name: 'GeminiAI', label: 'Gemini', envVar: 'GEMINI_MODEL', defaultModel: 'gemini-3.8-flash', create: config => new GeminiAI(config) },
  { name: 'OpenAIProvider', label: 'OpenAI', envVar: 'OPENAI_MODEL', defaultModel: 'gpt-6-luna', create: config => new OpenAIProvider(config) },
  { name: 'AnthropicAI', label: 'Anthropic', envVar: 'ANTHROPIC_MODEL', defaultModel: 'claude-haiku-5-5', create: config => new AnthropicAI(config) },
  { name: 'OllamaAI', label: 'Ollama', envVar: 'OLLAMA_MODEL', defaultModel: 'llama3.2', create: config => new OllamaAI(config) },
];

const validAIResponse = JSON.stringify({
  summary: 'Tailored summary',
  experience: [{ profile_index: 0, description: 'Tailored description' }],
  skills: [{ category_index: 0, item_indexes: [0] }],
});

function stubFetch(body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function stubFetchResponse(body: string, status: number) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(body, { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function completionBody(content: string) {
  return {
    choices: [{ message: { content } }],
    content: [{ type: 'text', text: content }],
    candidates: [{ content: { parts: [{ text: content }] } }],
    message: { content },
  };
}

function sentBody(fetchMock: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const init = fetchMock.mock.calls[0][1] as RequestInit;
  return JSON.parse(init.body as string);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('AI provider models', () => {
  describe.each(providers)('$name', ({ envVar, defaultModel, create }) => {
    it('uses the injected model', () => {
      expect(create({ model: 'custom-model' }).getModel()).toBe('custom-model');
    });

    it('falls back to a current default model when no model is injected', () => {
      expect(create().getModel()).toBe(defaultModel);
    });

    it(`ignores ${envVar} in process.env; configuration is injected`, () => {
      vi.stubEnv(envVar, 'env-model');

      expect(create().getModel()).toBe(defaultModel);
    });
  });
});

describe('AI provider API keys', () => {
  it.each(providers.filter(provider => provider.name !== 'OllamaAI'))(
    '$name sends the injected API key and ignores AI_API_KEY in process.env',
    async ({ create }) => {
      vi.stubEnv('AI_API_KEY', 'env-key');
      const fetchMock = stubFetch({
        choices: [{ message: { content: validAIResponse } }],
        content: [{ type: 'text', text: validAIResponse }],
        candidates: [{ content: { parts: [{ text: validAIResponse }] } }],
      });

      await create({ apiKey: 'injected-key' }).generateCV(createMockProfile(), 'Vacancy', 'en');

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      const sent = `${url} ${JSON.stringify(init.headers)}`;
      expect(sent).toContain('injected-key');
      expect(sent).not.toContain('env-key');
    },
  );

  it.each(providers.filter(provider => provider.name !== 'OllamaAI'))(
    '$name rejects a request when no API key is injected',
    async ({ create }) => {
      vi.stubEnv('AI_API_KEY', 'env-key');
      stubFetch({});

      await expect(create().generateCV(createMockProfile(), 'Vacancy', 'en')).rejects.toMatchObject({
        code: 'AI_ERROR',
        suggestion: 'Set AI_API_KEY in your .env file',
      });
      await expect(create().generateCV(createMockProfile(), 'Vacancy', 'en')).rejects.toBeInstanceOf(DomainError);
    },
  );

  it('OllamaAI calls the injected base URL', async () => {
    vi.stubEnv('OLLAMA_BASE_URL', 'http://env-host:1');
    const fetchMock = stubFetch({ message: { content: validAIResponse } });

    await new OllamaAI({ baseUrl: 'http://ollama.internal:11434' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(fetchMock.mock.calls[0][0]).toBe('http://ollama.internal:11434/api/chat');
  });
});

describe('AI provider requests', () => {
  it('AnthropicAI reads the text block when a thinking block comes first', async () => {
    const fetchMock = stubFetch({
      content: [
        { type: 'thinking', thinking: '' },
        { type: 'text', text: validAIResponse },
      ],
    });

    const cv = await new AnthropicAI({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(cv.summary).toBe('Tailored summary');
    expect(sentBody(fetchMock)).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 16000 });
    expect(sentBody(fetchMock)).not.toHaveProperty('temperature');
  });

  it('OpenAIProvider sends max_completion_tokens without temperature', async () => {
    const fetchMock = stubFetch({ choices: [{ message: { content: validAIResponse } }] });

    const cv = await new OpenAIProvider({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(cv.summary).toBe('Tailored summary');
    const body = sentBody(fetchMock);
    expect(body).toMatchObject({ model: 'gpt-6-luna', max_completion_tokens: 16000 });
    expect(body).not.toHaveProperty('max_tokens');
    expect(body).not.toHaveProperty('temperature');
  });

  it('GroqAI sends the configured model', async () => {
    const fetchMock = stubFetch({ choices: [{ message: { content: validAIResponse } }] });

    await new GroqAI({ apiKey: 'test-key', model: 'qwen/qwen3.8-27b' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(sentBody(fetchMock)).toMatchObject({ model: 'qwen/qwen3.8-27b' });
  });

  it('GeminiAI calls the configured model endpoint', async () => {
    const fetchMock = stubFetch({ candidates: [{ content: { parts: [{ text: validAIResponse }] } }] });

    await new GeminiAI({ apiKey: 'test-key', model: 'gemini-3.6-flash' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(String(fetchMock.mock.calls[0][0])).toContain('/models/gemini-3.6-flash:generateContent');
  });
});

describe('AI provider error handling', () => {
  it.each(providers)('$name reports API errors with the provider name, status and response detail', async ({ label, create }) => {
    stubFetchResponse('{"error":"upstream exploded"}', 400);

    await expect(create({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en')).rejects.toMatchObject({
      message: `${label} API error: 400 - {"error":"upstream exploded"}`,
      code: 'AI_ERROR',
    });
  });

  it.each(providers.filter(provider => provider.name !== 'OllamaAI'))(
    '$name suggests checking the API key when the API rejects the request',
    async ({ create }) => {
      stubFetchResponse('unauthorized', 401);

      await expect(create({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en')).rejects.toMatchObject({
        suggestion: 'Check your AI_API_KEY and try again',
      });
    },
  );

  it('OllamaAI suggests starting Ollama when the API rejects the request', async () => {
    stubFetchResponse('not found', 404);

    await expect(new OllamaAI().generateCV(createMockProfile(), 'Vacancy', 'en')).rejects.toMatchObject({
      suggestion: 'Make sure Ollama is running locally (ollama serve)',
    });
  });

  it.each(providers)('$name reports a response that is not JSON with the provider name', async ({ label, create }) => {
    stubFetch(completionBody('not json at all'));

    await expect(create({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en')).rejects.toMatchObject({
      message: `Failed to parse ${label} response as JSON`,
      code: 'AI_ERROR',
      suggestion: 'The AI returned an invalid format. Try regenerating.',
    });
  });

  it('GeminiAI sends the API key in a header instead of the URL', async () => {
    const fetchMock = stubFetch(completionBody(validAIResponse));

    await new GeminiAI({ apiKey: 'secret-key' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain('secret-key');
    expect(init.headers).toMatchObject({ 'x-goog-api-key': 'secret-key' });
  });
});

describe('AI provider structured output', () => {
  const expectedSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['summary', 'experience', 'skills', 'match'],
    properties: {
      summary: { type: 'string' },
      experience: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['profile_index', 'description'],
          properties: {
            profile_index: { type: 'integer' },
            description: { type: 'string' },
          },
        },
      },
      skills: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['category_index', 'item_indexes'],
          properties: {
            category_index: { type: 'integer' },
            item_indexes: { type: 'array', items: { type: 'integer' } },
          },
        },
      },
      match: {
        type: 'object',
        additionalProperties: false,
        required: ['score', 'missing_keywords'],
        properties: {
          score: { type: 'integer' },
          missing_keywords: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  };

  it('OpenAIProvider requests a strict JSON schema response', async () => {
    const fetchMock = stubFetch(completionBody(validAIResponse));

    await new OpenAIProvider({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(sentBody(fetchMock).response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'tailored_cv', strict: true, schema: expectedSchema },
    });
  });

  it('GroqAI requests JSON object mode, which every Groq model supports', async () => {
    const fetchMock = stubFetch(completionBody(validAIResponse));

    await new GroqAI({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(sentBody(fetchMock).response_format).toEqual({ type: 'json_object' });
  });

  it('AnthropicAI requests a JSON schema output format', async () => {
    const fetchMock = stubFetch(completionBody(validAIResponse));

    await new AnthropicAI({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(sentBody(fetchMock).output_config).toEqual({ format: { type: 'json_schema', schema: expectedSchema } });
  });

  it('OllamaAI constrains the response with the JSON schema', async () => {
    const fetchMock = stubFetch(completionBody(validAIResponse));

    await new OllamaAI().generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(sentBody(fetchMock).format).toEqual(expectedSchema);
  });

  it('GeminiAI requests a JSON response', async () => {
    const fetchMock = stubFetch(completionBody(validAIResponse));

    await new GeminiAI({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(sentBody(fetchMock)).toMatchObject({ generationConfig: { responseMimeType: 'application/json' } });
  });

  it.each(providers)('$name no longer strips markdown code fences from the response', async ({ label, create }) => {
    stubFetch(completionBody('```json\n' + validAIResponse + '\n```'));

    await expect(create({ apiKey: 'test-key' }).generateCV(createMockProfile(), 'Vacancy', 'en')).rejects.toMatchObject({
      message: `Failed to parse ${label} response as JSON`,
    });
  });
});
