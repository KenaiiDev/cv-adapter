import { DomainError } from '../../domain/errors/DomainError.js';
import type { Logger } from '../../interfaces/Logger.js';

export function reportCommandError(error: unknown, logger: Logger): void {
  if (error instanceof DomainError) {
    logger.error(error.toString());
  } else {
    logger.error('❌ Unexpected error:', error);
  }
}
