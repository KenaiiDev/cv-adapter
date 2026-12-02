import { DEFAULT_CV_FILENAME } from '../../interfaces/GeneratePrompts.js';

const MAX_FILENAME_LENGTH = 200;
const INVALID_CHARACTERS = /[<>:"/\\|?*\u0000-\u001f]+/g;

/**
 * Turns user input into a bare filename (no extension) that cannot leave the
 * output directory: parent references, path separators and characters that
 * are invalid on common filesystems are removed.
 */
export function sanitizeFilename(input: string): string {
  const sanitized = input
    .replace(/\.\.+/g, '')
    .replace(INVALID_CHARACTERS, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[\s.-]+|[\s.-]+$/g, '')
    .slice(0, MAX_FILENAME_LENGTH)
    .replace(/[\s.-]+$/, '');

  return sanitized || DEFAULT_CV_FILENAME;
}
