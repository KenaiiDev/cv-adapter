import type { CVData } from '../domain/entities/CVData.js';
import type { Language } from './IAIProvider.js';

export interface CVDocumentGenerator {
  generate(cvData: CVData, language: Language): Promise<Buffer>;
}

export const OUTPUT_FORMATS = {
  pdf: { extension: 'pdf', label: 'PDF' },
  md: { extension: 'md', label: 'Markdown' },
  docx: { extension: 'docx', label: 'Word' },
} as const;

export type OutputFormat = keyof typeof OUTPUT_FORMATS;

export function isOutputFormat(value: string): value is OutputFormat {
  return Object.hasOwn(OUTPUT_FORMATS, value);
}
