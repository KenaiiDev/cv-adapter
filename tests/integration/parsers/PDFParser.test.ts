import { describe, it, expect, vi, beforeAll } from 'vitest';
import { PDFParser } from '../../../src/infrastructure/parsers/PDFParser.ts';
import { PDFGenerator } from '../../../src/infrastructure/pdf/PDFGenerator.ts';
import { createMockCVData } from '../../helpers/mockData.ts';

vi.mock('fs', async importOriginal => {
  const actual = await importOriginal<typeof import('fs')>();
  return { ...actual, readFileSync: vi.fn() };
});

import * as fs from 'fs';

/** Copies the bytes into a larger buffer, as Node does for files read into its shared pool. */
function atOffset(bytes: Buffer, offset: number): Buffer<ArrayBuffer> {
  const pool = Buffer.alloc(offset + bytes.length + 256, 0x41);
  bytes.copy(pool, offset);
  return pool.subarray(offset, offset + bytes.length);
}

describe('PDFParser with the real pdf-parse library', () => {
  const cvData = createMockCVData({ name: 'Grace Hopper' });
  let pdf: Buffer<ArrayBuffer>;

  beforeAll(async () => {
    const generated = await new PDFGenerator().generate(cvData, 'en');
    pdf = Buffer.alloc(generated.length);
    generated.copy(pdf);
  });

  it('reads a PDF whose buffer starts at a non-zero offset of a shared pool', async () => {
    vi.mocked(fs.readFileSync).mockReturnValue(atOffset(pdf, 144));

    const text = await new PDFParser().parse('/path/to/cv.pdf');

    expect(text).toContain('GRACE HOPPER');
  });

  it('reads a PDF whose buffer owns its memory from the start', async () => {
    const owned = Buffer.alloc(pdf.length);
    pdf.copy(owned);
    vi.mocked(fs.readFileSync).mockReturnValue(owned);

    const text = await new PDFParser().parse('/path/to/cv.pdf');

    expect(text).toContain('GRACE HOPPER');
  });
});
