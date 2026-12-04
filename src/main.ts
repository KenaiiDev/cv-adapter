#!/usr/bin/env node

import { Command } from 'commander';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import inquirer from 'inquirer';
import * as dotenv from 'dotenv';
import { readFileSync } from 'node:fs';
import { createInitCommand } from './application/commands/InitCommand.js';
import { createUpdateCommand } from './application/commands/UpdateCommand.js';
import { GenerateCommand } from './application/commands/GenerateCommand.js';
import { showProfileCommand, editProfileCommand } from './application/commands/ProfileCommand.js';
import { createAIProvider } from './infrastructure/ai/createAIProvider.js';
import { loadConfig } from './infrastructure/config/AppConfig.js';
import { InquirerGeneratedCVReview } from './infrastructure/confirmation/InquirerGeneratedCVReview.js';
import { NodeFileReader } from './infrastructure/files/NodeFileReader.js';
import { NodeFileWriter } from './infrastructure/files/NodeFileWriter.js';
import { CVMarkdownGenerator } from './infrastructure/markdown/CVMarkdownGenerator.js';
import { CVDocxGenerator } from './infrastructure/docx/CVDocxGenerator.js';
import { PDFGenerator } from './infrastructure/pdf/PDFGenerator.js';
import { ReadlineGeneratePrompts } from './infrastructure/prompts/ReadlineGeneratePrompts.js';
import { JSONProfileRepository } from './infrastructure/repositories/JSONProfileRepository.js';
import type { IAIProvider } from './interfaces/IAIProvider.js';
import type { IProfileExtractor } from './interfaces/IProfileExtractor.js';
import { createCvMcpServer } from './infrastructure/mcp/CvMcpServer.js';
import { defaultLogger, stderrLogger } from './interfaces/Logger.js';
import { reportCommandError } from './application/services/ReportCommandError.js';
import { resolveVacancy } from './application/services/ResolveVacancy.js';

const logger = defaultLogger;

dotenv.config();

const config = loadConfig(process.env);
const createConfiguredAIProvider = (): IAIProvider & IProfileExtractor => createAIProvider(config);
const initCommand = createInitCommand(createConfiguredAIProvider);
const updateCommand = createUpdateCommand(createConfiguredAIProvider);
const AI_PARSE_HELP = 'Parse the PDF with AI (sends the CV text to the AI provider)';

const documentGenerators = { pdf: new PDFGenerator(), md: new CVMarkdownGenerator(), docx: new CVDocxGenerator() };
const generateCommand = new GenerateCommand(
  new JSONProfileRepository(),
  createConfiguredAIProvider,
  new InquirerGeneratedCVReview(),
  new ReadlineGeneratePrompts(),
  documentGenerators,
  new NodeFileWriter(),
);

const program = new Command();
const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

program
  .name('cv')
  .description('CV Adapter - Generate tailored CVs from job vacancies')
  .version(version);

program
  .command('init')
  .description('Initialize profile from a PDF CV')
  .requiredOption('--pdf <path>', 'Path to PDF file')
  .option('--lang <es|en>', 'Language of the CV', 'es')
  .option('--ai-parse', AI_PARSE_HELP)
  .action(async (opts) => {
    await initCommand.execute(opts.pdf, opts.lang, { aiParse: opts.aiParse });
  });

program
  .command('update')
  .description('Update profile from a new PDF')
  .requiredOption('--pdf <path>', 'Path to PDF file')
  .option('--lang <es|en>', 'Language of the CV', 'es')
  .option('--yes', 'Replace the profile without interactive confirmation')
  .option('--ai-parse', AI_PARSE_HELP)
  .action(async (opts) => {
    await updateCommand.execute(opts.pdf, opts.lang, { yes: opts.yes, aiParse: opts.aiParse });
  });

program
  .command('generate')
  .description('Generate a tailored CV for a job vacancy')
  .argument('[vacancy]', 'Job vacancy description (or use --file)')
  .option('--file <path>', 'Read the job vacancy description from a file')
  .option('--lang <es|en>', 'Language for the output CV')
  .option('--format <pdf|md|docx>', 'Output format: pdf, md (Markdown) or docx (Word)', 'pdf')
  .option('--yes', 'Approve the generated CV without interactive review')
  .action(async (vacancyArgument: string | undefined, opts) => {
    const vacancy = await resolveVacancy({ argument: vacancyArgument, file: opts.file }, new NodeFileReader());
    await generateCommand.execute(vacancy, opts.lang, { yes: opts.yes, format: opts.format });
  });

program
  .command('profile')
  .description('View or edit the current profile')
  .option('--show', 'Show current profile')
  .option('--edit', 'Edit profile in $EDITOR through a staged file')
  .option('--yes', 'Replace the profile without interactive confirmation')
  .action(async (opts) => {
    if (opts.show) {
      await showProfileCommand.execute();
    } else if (opts.edit) {
      await editProfileCommand.execute({ yes: opts.yes });
    } else {
      await showProfileCommand.execute();
    }
  });

program
  .command('mcp')
  .description('Start an MCP server over stdio (tools: preview_cv, export_cv, get_profile)')
  .option('--output-dir <dir>', 'Directory where export_cv writes files (default: current directory)')
  .action(async (opts) => {
    const server = createCvMcpServer({
      repository: new JSONProfileRepository(),
      aiProviderFactory: createConfiguredAIProvider,
      documentGenerators,
      fileWriter: new NodeFileWriter(),
      outputDir: opts.outputDir ?? process.cwd(),
      version,
      logger: stderrLogger,
    });
    await server.connect(new StdioServerTransport());
  });

program
  .command('interactive')
  .alias('i')
  .description('Run in interactive mode')
  .action(async () => {
    logger.log('\n╔═══════════════════════════════════════╗');
    logger.log('║           CV ADAPTER                   ║');
    logger.log('╚═══════════════════════════════════════╝\n');

    const { option } = await inquirer.prompt([
      {
        type: 'list',
        name: 'option',
        message: 'Select an option:',
        choices: [
          'Generate CV for vacancy',
          'View current profile',
          'Update profile from PDF',
          'Edit profile manually',
          'Exit',
        ],
      },
    ]);

    switch (option) {
      case 'Generate CV for vacancy': {
        const { vacancy } = await inquirer.prompt([
          {
            type: 'input',
            name: 'vacancy',
            message: 'Paste the job vacancy description:',
          },
        ]);
        await generateCommand.execute(vacancy);
        break;
      }
      case 'View current profile':
        await showProfileCommand.execute();
        break;
      case 'Update profile from PDF': {
        const { pdfPath } = await inquirer.prompt([
          {
            type: 'input',
            name: 'pdfPath',
            message: 'Enter path to PDF:',
          },
        ]);
        await updateCommand.execute(pdfPath);
        break;
      }
      case 'Edit profile manually':
        await editProfileCommand.execute();
        break;
      case 'Exit':
        logger.log('👋 Goodbye!');
        break;
    }
  });

try {
  await program.parseAsync();
} catch (error) {
  reportCommandError(error, logger);
  process.exitCode = 1;
}
