import { describe, it, expect, vi, afterEach } from 'vitest';
import { GroqAI } from '../../../../src/infrastructure/ai/GroqAI.ts';
import { GeminiAI } from '../../../../src/infrastructure/ai/GeminiAI.ts';
import { OpenAIProvider } from '../../../../src/infrastructure/ai/OpenAI.ts';
import { AnthropicAI } from '../../../../src/infrastructure/ai/AnthropicAI.ts';
import { OllamaAI } from '../../../../src/infrastructure/ai/OllamaAI.ts';
import type { BaseAIProvider } from '../../../../src/infrastructure/ai/base.ts';
import { createMockProfile } from '../../../helpers/mockData.ts';

const providers: Array<{
  name: string;
  envVar: string;
  defaultModel: string;
  create: () => BaseAIProvider;
}> = [
  { name: 'GroqAI', envVar: 'GROQ_MODEL', defaultModel: 'openai/gpt-oss-120b', create: () => new GroqAI() },
  { name: 'GeminiAI', envVar: 'GEMINI_MODEL', defaultModel: 'gemini-3.8-flash', create: () => new GeminiAI() },
  { name: 'OpenAIProvider', envVar: 'OPENAI_MODEL', defaultModel: 'gpt-6-luna', create: () => new OpenAIProvider() },
  { name: 'AnthropicAI', envVar: 'ANTHROPIC_MODEL', defaultModel: 'claude-haiku-5-5', create: () => new AnthropicAI() },
  { name: 'OllamaAI', envVar: 'OLLAMA_MODEL', defaultModel: 'llama3.2', create: () => new OllamaAI() },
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
    it(`uses ${envVar} when it is set`, () => {
      vi.stubEnv(envVar, 'custom-model');

      expect(create().getModel()).toBe('custom-model');
    });

    it('falls back to a current default model when the variable is unset', () => {
      vi.stubEnv(envVar, '');

      expect(create().getModel()).toBe(defaultModel);
    });
  });
});

describe('AI provider requests', () => {
  it('AnthropicAI reads the text block when a thinking block comes first', async () => {
    vi.stubEnv('AI_API_KEY', 'test-key');
    const fetchMock = stubFetch({
      content: [
        { type: 'thinking', thinking: '' },
        { type: 'text', text: validAIResponse },
      ],
    });

    const cv = await new AnthropicAI().generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(cv.summary).toBe('Tailored summary');
    expect(sentBody(fetchMock)).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 16000 });
    expect(sentBody(fetchMock)).not.toHaveProperty('temperature');
  });

  it('OpenAIProvider sends max_completion_tokens without temperature', async () => {
    vi.stubEnv('AI_API_KEY', 'test-key');
    const fetchMock = stubFetch({ choices: [{ message: { content: validAIResponse } }] });

    const cv = await new OpenAIProvider().generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(cv.summary).toBe('Tailored summary');
    const body = sentBody(fetchMock);
    expect(body).toMatchObject({ model: 'gpt-6-luna', max_completion_tokens: 16000 });
    expect(body).not.toHaveProperty('max_tokens');
    expect(body).not.toHaveProperty('temperature');
  });

  it('GroqAI sends the configured model', async () => {
    vi.stubEnv('AI_API_KEY', 'test-key');
    vi.stubEnv('GROQ_MODEL', 'qwen/qwen3.8-27b');
    const fetchMock = stubFetch({ choices: [{ message: { content: validAIResponse } }] });

    await new GroqAI().generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(sentBody(fetchMock)).toMatchObject({ model: 'qwen/qwen3.8-27b' });
  });

  it('GeminiAI calls the configured model endpoint', async () => {
    vi.stubEnv('AI_API_KEY', 'test-key');
    vi.stubEnv('GEMINI_MODEL', 'gemini-3.6-flash');
    const fetchMock = stubFetch({ candidates: [{ content: { parts: [{ text: validAIResponse } ] } }] });

    await new GeminiAI().generateCV(createMockProfile(), 'Vacancy', 'en');

    expect(String(fetchMock.mock.calls[0][0])).toContain('/models/gemini-3.6-flash:generateContent');
  });
});
