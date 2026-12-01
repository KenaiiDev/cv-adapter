import { describe, expect, it, vi } from 'vitest';
import { reportCommandError } from '../../../../src/application/services/ReportCommandError.ts';
import { DomainError } from '../../../../src/domain/errors/DomainError.ts';
import type { Logger } from '../../../../src/interfaces/Logger.ts';

function createLogger(): Logger {
  return { log: vi.fn(), error: vi.fn(), warn: vi.fn() };
}

describe('reportCommandError', () => {
  it('reports a DomainError with its code and suggestion', () => {
    const logger = createLogger();
    const error = new DomainError('No profile found.', 'PROFILE_NOT_FOUND', 'Run: cv init');

    reportCommandError(error, logger);

    expect(logger.error).toHaveBeenCalledOnce();
    expect(logger.error).toHaveBeenCalledWith(error.toString());
  });

  it('reports an unexpected error with its original object', () => {
    const logger = createLogger();
    const error = new Error('boom');

    reportCommandError(error, logger);

    expect(logger.error).toHaveBeenCalledOnce();
    expect(logger.error).toHaveBeenCalledWith('❌ Unexpected error:', error);
  });
});
