import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CVData } from '../../../../src/domain/entities/CVData.ts';

const { prompt } = vi.hoisted(() => ({ prompt: vi.fn() }));

vi.mock('inquirer', () => ({
  default: { prompt },
}));

import { InquirerGeneratedCVReview } from '../../../../src/infrastructure/confirmation/InquirerGeneratedCVReview.ts';
import { formatCVPreview } from '../../../../src/application/services/FormatCVPreview.ts';
import type { Logger } from '../../../../src/interfaces/Logger.ts';

describe('InquirerGeneratedCVReview', () => {
  const cvData: CVData = {
    name: 'Ada Lovelace',
    contact: { email: 'ada@example.com' },
    experience: [],
    education: [],
    skills: [],
    languages: [],
    summary: 'Mathematician and software pioneer.',
    generated_at: '2024-02-01T00:00:00.000Z',
  };
  const originalIsTTY = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
  let stdout: ReturnType<typeof vi.spyOn>;
  let logger: Logger;

  beforeEach(() => {
    Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: true });
    prompt.mockResolvedValue({ approved: true });
    stdout = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    logger = { log: vi.fn(), error: vi.fn(), warn: vi.fn() };
  });

  afterEach(() => {
    if (originalIsTTY) {
      Object.defineProperty(process.stdin, 'isTTY', originalIsTTY);
    } else {
      Reflect.deleteProperty(process.stdin, 'isTTY');
    }
    stdout.mockRestore();
    prompt.mockReset();
  });

  it('emits the formatted preview through the injected logger before asking for approval', async () => {
    const review = new InquirerGeneratedCVReview(logger);

    await review.review(cvData);

    expect(logger.log).toHaveBeenCalledWith(`\n${formatCVPreview(cvData)}\n`);
    expect(stdout).not.toHaveBeenCalled();
  });

  it('defaults approval to false', async () => {
    const review = new InquirerGeneratedCVReview(logger);

    await review.review(cvData);

    expect(prompt).toHaveBeenCalledWith([
      expect.objectContaining({ default: false }),
    ]);
  });

  it('rejects without emitting or prompting when standard input is not a TTY', async () => {
    Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: false });
    const review = new InquirerGeneratedCVReview(logger);

    await expect(review.review(cvData)).resolves.toBe(false);

    expect(logger.log).not.toHaveBeenCalled();
    expect(prompt).not.toHaveBeenCalled();
  });
});
