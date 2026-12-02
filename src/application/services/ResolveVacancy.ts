import type { FileReader } from '../../interfaces/FileReader.js';
import { DomainError } from '../../domain/errors/DomainError.js';

export interface VacancyInput {
  argument?: string;
  file?: string;
}

/** Returns the vacancy text from either the command argument or --file. */
export async function resolveVacancy(input: VacancyInput, fileReader: FileReader): Promise<string> {
  if (input.argument !== undefined && input.file !== undefined) {
    throw new DomainError(
      'Pass the vacancy as an argument or with --file, not both',
      'GENERATE_VACANCY_CONFLICT',
    );
  }

  if (input.file === undefined) {
    if (!input.argument?.trim()) {
      throw new DomainError(
        'A job vacancy is required',
        'GENERATE_VACANCY_REQUIRED',
        'Pass the vacancy text as an argument or use --file <path>',
      );
    }
    return input.argument;
  }

  let content: string;
  try {
    content = await fileReader.read(input.file);
  } catch {
    throw new DomainError(
      `Could not read the vacancy file: ${input.file}`,
      'FILE_NOT_FOUND',
      'Check that the file exists and is readable',
    );
  }

  const vacancy = content.trim();
  if (!vacancy) {
    throw new DomainError(
      `Vacancy file is empty: ${input.file}`,
      'GENERATE_VACANCY_REQUIRED',
      'Add the job vacancy text to the file',
    );
  }
  return vacancy;
}
