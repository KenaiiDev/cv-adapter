import { describe, expect, it } from 'vitest';
import { sanitizeFilename } from '../../../../src/application/services/SanitizeFilename.ts';
import { DEFAULT_CV_FILENAME } from '../../../../src/interfaces/GeneratePrompts.ts';

describe('sanitizeFilename', () => {
  it('keeps a plain filename unchanged', () => {
    expect(sanitizeFilename('ada-lovelace_cv 2024')).toBe('ada-lovelace_cv 2024');
  });

  it('removes parent directory references', () => {
    expect(sanitizeFilename('../../outside/cv')).toBe('outside-cv');
  });

  it('replaces path separators', () => {
    expect(sanitizeFilename('reports/2024\\cv')).toBe('reports-2024-cv');
  });

  it('replaces characters that are invalid in filenames', () => {
    expect(sanitizeFilename('cv<>:"|?*\u0000final')).toBe('cv-final');
  });

  it('strips leading and trailing dots, dashes and spaces', () => {
    expect(sanitizeFilename(' .hidden-cv. ')).toBe('hidden-cv');
  });

  it('falls back to the default filename when nothing valid remains', () => {
    expect(sanitizeFilename('../..//')).toBe(DEFAULT_CV_FILENAME);
    expect(sanitizeFilename('   ')).toBe(DEFAULT_CV_FILENAME);
  });

  it('limits the filename length', () => {
    expect(sanitizeFilename('a'.repeat(300))).toHaveLength(200);
  });
});
