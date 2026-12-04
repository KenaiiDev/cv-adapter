import { describe, expect, it, vi } from 'vitest';
import { PDFGenerator } from '../../../../src/infrastructure/pdf/PDFGenerator.ts';
import { CVDataToPdfmakeConverter } from '../../../../src/infrastructure/pdf/CVDataToPdfmakeConverter.ts';
import { createMockCVData } from '../../../helpers/mockData.ts';

function withContent(node: Record<string, unknown>): void {
  const original = CVDataToPdfmakeConverter.prototype.toDocDefinition;
  vi.spyOn(CVDataToPdfmakeConverter.prototype, 'toDocDefinition').mockImplementation(function (this: CVDataToPdfmakeConverter, cvData, lang) {
    const definition = original.call(this, cvData, lang);
    return { ...definition, content: [...definition.content, node] } as ReturnType<typeof original>;
  });
}

describe('PDFGenerator', () => {
  it('renders a PDF with the built-in fonts', async () => {
    const pdf = await new PDFGenerator().generate(createMockCVData(), 'en');

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('refuses to read local files referenced by the document', async () => {
    withContent({ image: '/etc/hostname' });

    await expect(new PDFGenerator().generate(createMockCVData(), 'en')).rejects.toThrow(/access policy/i);
  });

  it('refuses to fetch URLs referenced by the document', async () => {
    withContent({ image: 'https://example.com/tracker.png' });

    await expect(new PDFGenerator().generate(createMockCVData(), 'en')).rejects.toThrow(/access policy/i);
  });
});
