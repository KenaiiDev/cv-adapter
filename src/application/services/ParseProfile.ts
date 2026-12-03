import * as fs from 'fs';
import { validateProfile, type Profile } from '../../domain/entities/Profile.js';
import type { IParser } from '../../interfaces/IParser.js';
import type { IProfileExtractor } from '../../interfaces/IProfileExtractor.js';
import { DomainError } from '../../domain/errors/DomainError.js';

export class ParseProfile {
  constructor(
    private parser: IParser,
    private createExtractor?: () => IProfileExtractor,
  ) {}

  async fromPDF(filePath: string, lang: 'es' | 'en' = 'es'): Promise<Profile> {
    const text = await this.readPDF(filePath);

    const name = this.extractName(text);

    return validateProfile(this.parser.toProfile(text, name));
  }

  /** Parses the PDF text with the configured AI provider instead of the regex parser. */
  async fromPDFWithAI(filePath: string): Promise<Profile> {
    const text = await this.readPDF(filePath);

    if (!this.createExtractor) {
      throw new DomainError(
        'AI parsing is not available',
        'AI_ERROR',
        'Run the command without --ai-parse to use the default parser'
      );
    }

    const extracted = await this.createExtractor().extractProfile(text);
    return validateProfile({ ...extracted, updated_at: new Date().toISOString().split('T')[0] });
  }

  private async readPDF(filePath: string): Promise<string> {
    if (!fs.existsSync(filePath)) {
      throw new DomainError(
        `File not found: ${filePath}`,
        'FILE_NOT_FOUND',
        'Check the path to your PDF file'
      );
    }

    return this.parser.parse(filePath);
  }

  private extractName(text: string): string {
    const lines = text.split('\n').filter(l => l.trim().length > 0);
    if (lines.length === 0) return 'Unknown';

    const firstLine = lines[0].trim();

    if (firstLine.includes('@') || firstLine.includes('http')) {
      return lines.length > 1 ? lines[1].trim() : 'Unknown';
    }

    return firstLine;
  }
}
