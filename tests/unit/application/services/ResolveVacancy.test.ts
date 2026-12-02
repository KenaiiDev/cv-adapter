import { describe, expect, it, vi } from 'vitest';
import { resolveVacancy } from '../../../../src/application/services/ResolveVacancy.ts';
import type { FileReader } from '../../../../src/interfaces/FileReader.ts';

function reader(content: string | Error): FileReader & { read: ReturnType<typeof vi.fn> } {
  return {
    read: content instanceof Error ? vi.fn().mockRejectedValue(content) : vi.fn().mockResolvedValue(content),
  };
}

describe('resolveVacancy', () => {
  it('returns the vacancy passed as an argument without reading files', async () => {
    const fileReader = reader('unused');

    await expect(resolveVacancy({ argument: 'Senior Python developer' }, fileReader)).resolves.toBe('Senior Python developer');
    expect(fileReader.read).not.toHaveBeenCalled();
  });

  it('reads the vacancy from --file', async () => {
    const fileReader = reader('  Senior Python developer\n');

    await expect(resolveVacancy({ file: 'vacancy.txt' }, fileReader)).resolves.toBe('Senior Python developer');
    expect(fileReader.read).toHaveBeenCalledWith('vacancy.txt');
  });

  it('rejects a vacancy argument combined with --file', async () => {
    await expect(resolveVacancy({ argument: 'text', file: 'vacancy.txt' }, reader('x'))).rejects.toMatchObject({
      message: 'Pass the vacancy as an argument or with --file, not both',
      code: 'GENERATE_VACANCY_CONFLICT',
    });
  });

  it('requires a vacancy argument or --file', async () => {
    await expect(resolveVacancy({}, reader('x'))).rejects.toMatchObject({
      message: 'A job vacancy is required',
      code: 'GENERATE_VACANCY_REQUIRED',
      suggestion: 'Pass the vacancy text as an argument or use --file <path>',
    });
  });

  it('rejects an empty vacancy file', async () => {
    await expect(resolveVacancy({ file: 'empty.txt' }, reader(' \n'))).rejects.toMatchObject({
      message: 'Vacancy file is empty: empty.txt',
      code: 'GENERATE_VACANCY_REQUIRED',
    });
  });

  it('reports a vacancy file that cannot be read', async () => {
    await expect(resolveVacancy({ file: 'missing.txt' }, reader(new Error('ENOENT')))).rejects.toMatchObject({
      message: 'Could not read the vacancy file: missing.txt',
      code: 'FILE_NOT_FOUND',
      suggestion: 'Check that the file exists and is readable',
    });
  });
});
