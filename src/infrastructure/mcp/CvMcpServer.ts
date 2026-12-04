import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import { McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import * as z from 'zod';
import type { CVData } from '../../domain/entities/CVData.js';
import type { Profile } from '../../domain/entities/Profile.js';
import { DomainError } from '../../domain/errors/DomainError.js';
import { GenerateCV } from '../../application/services/GenerateCV.js';
import { formatCVPreview } from '../../application/services/FormatCVPreview.js';
import { sanitizeFilename } from '../../application/services/SanitizeFilename.js';
import type { IAIProvider, Language } from '../../interfaces/IAIProvider.js';
import type { IProfileRepository } from '../../interfaces/IProfileRepository.js';
import { OUTPUT_FORMATS, type CVDocumentGenerator, type OutputFormat } from '../../interfaces/CVDocumentGenerator.js';
import type { FileWriter } from '../../interfaces/FileWriter.js';
import { DEFAULT_CV_FILENAME } from '../../interfaces/GeneratePrompts.js';
import type { Logger } from '../../interfaces/Logger.js';

export interface CvMcpServerDependencies {
  repository: IProfileRepository;
  aiProviderFactory: () => IAIProvider;
  documentGenerators: Record<OutputFormat, CVDocumentGenerator>;
  fileWriter: FileWriter;
  /** Directory every exported file is written to; tool input can only choose the file name. */
  outputDir: string;
  version: string;
  /** Must not write to stdout: on the stdio transport stdout carries the protocol. */
  logger: Logger;
  createId?: () => string;
}

interface StoredPreview {
  cvData: CVData;
  language: Language;
}

const LANGUAGES = ['es', 'en'] as const;
const FORMATS = Object.keys(OUTPUT_FORMATS) as [OutputFormat, ...OutputFormat[]];

/**
 * MCP adapter over the generation use cases. Approval happens between the two
 * tools: preview_cv only generates and stores the CV in memory, and export_cv
 * writes a file only for a preview id the client sends back.
 */
export function createCvMcpServer(dependencies: CvMcpServerDependencies): McpServer {
  const { repository, aiProviderFactory, documentGenerators, fileWriter, outputDir, logger } = dependencies;
  const createId = dependencies.createId ?? randomUUID;
  const previews = new Map<string, StoredPreview>();
  const server = new McpServer({ name: 'cv-adapter', version: dependencies.version });

  server.registerTool(
    'preview_cv',
    {
      title: 'Preview tailored CV',
      description:
        'Generate a CV tailored to a job vacancy from the stored profile. Returns a preview id, the CV preview, '
        + 'the vacancy match score and the missing keywords. Writes no files. Show the preview to the user and '
        + 'call export_cv with the preview id only after they approve it.',
      inputSchema: z.object({
        vacancy: z.string().trim().min(1).describe('Full job vacancy description'),
        lang: z.enum(LANGUAGES).describe('Language of the generated CV: es or en'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ vacancy, lang }) => toolResult(async () => {
      const profile = await loadProfile(repository);
      const cvData = await new GenerateCV(aiProviderFactory(), logger).execute(profile, vacancy, lang);
      const id = createId();
      previews.set(id, { cvData, language: lang });
      return `Preview ID: ${id}\n\n${formatCVPreview(cvData)}`;
    }),
  );

  server.registerTool(
    'export_cv',
    {
      title: 'Export approved CV',
      description:
        'Write a CV previously returned by preview_cv to a file, after the user approved that preview. '
        + 'The file is written to the server output directory; path only sets the file name.',
      inputSchema: z.object({
        id: z.string().min(1).describe('Preview id returned by preview_cv'),
        format: z.enum(FORMATS).default('pdf').describe('Output format: pdf, md or docx'),
        path: z.string().optional().describe(`File name without extension (default: ${DEFAULT_CV_FILENAME})`),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, format, path: requestedName }) => toolResult(async () => {
      const preview = previews.get(id);
      if (!preview) {
        throw new DomainError(
          `No CV preview with id "${id}"`,
          'PREVIEW_NOT_FOUND',
          'Call preview_cv first and pass the preview id it returns',
        );
      }

      const document = await documentGenerators[format].generate(preview.cvData, preview.language);
      const filename = `${sanitizeFilename(requestedName ?? DEFAULT_CV_FILENAME)}.${OUTPUT_FORMATS[format].extension}`;
      const outputPath = path.join(path.resolve(outputDir), filename);
      await fileWriter.write(outputPath, document);
      return `${OUTPUT_FORMATS[format].label} saved to: ${outputPath}`;
    }),
  );

  server.registerTool(
    'get_profile',
    {
      title: 'Get profile',
      description: 'Return the stored CV profile as JSON (read-only).',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => toolResult(async () => JSON.stringify(await loadProfile(repository), null, 2)),
  );

  return server;
}

async function loadProfile(repository: IProfileRepository): Promise<Profile> {
  const profile = await repository.load();
  if (!profile) {
    throw new DomainError(
      'No profile found. Run "cv init --pdf <path>" first.',
      'PROFILE_NOT_FOUND',
      'Run: cv init --pdf ~/path/to/your/cv.pdf',
    );
  }
  return profile;
}

async function toolResult(run: () => Promise<string>): Promise<CallToolResult> {
  try {
    return { content: [{ type: 'text', text: await run() }] };
  } catch (error) {
    return { content: [{ type: 'text', text: describeError(error) }], isError: true };
  }
}

function describeError(error: unknown): string {
  if (error instanceof DomainError) {
    return [
      `Error: ${error.message}`,
      `Code: ${error.code}`,
      ...(error.suggestion ? [`Suggestion: ${error.suggestion}`] : []),
    ].join('\n');
  }
  return `Error: ${error instanceof Error ? error.message : String(error)}`;
}
