import type { Language } from './IAIProvider.js';

export const DEFAULT_CV_FILENAME = 'CV-generated';

export interface GeneratePrompts {
  requestLanguage(): Promise<Language>;
  requestFilename(): Promise<string>;
}
