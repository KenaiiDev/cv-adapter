# CV Adapter

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node ^20.19 or >=22.12](https://img.shields.io/badge/node-%5E20.19%20%7C%7C%20%3E%3D22.12-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![pnpm](https://img.shields.io/badge/pnpm-10.26.0-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)

TypeScript CLI that generates CVs tailored to job openings using AI. Direct PDF output in Harvard format, without browser dependencies.

## Features

- **Multi-provider AI**: Groq, Gemini, OpenAI, Anthropic, Ollama, using each provider's JSON or structured output mode
- **Relevant content first**: the AI selects and orders the experiences and skills from your profile that best match the vacancy, without inventing new ones. Titles, companies and dates always come from your profile
- **Direct PDF generation with pdfmake** — no Chromium or external dependencies required
- **Markdown and Word export** with `--format md` or `--format docx`
- **Vacancy match score** and missing keywords in the preview, so you know what the CV cannot claim
- **Optional AI parsing** of your PDF CV with `--ai-parse`; the regex parser stays the default
- **MCP server** (`cv mcp`): generate and export CVs from an AI assistant, with your approval between preview and export
- **Bilingual**: Spanish / English
- **Reusable profile** stored in `~/.cv-adapter/profile.json`
- **Harvard format**: clean, ATS-friendly, optimized for one page

## Setup

```bash
pnpm install
```

Copy `.env.example` to `.env` and add your API key:

```bash
cp .env.example .env
```

Get your API key from:
- **Groq** (recommended, free): https://console.groq.com
- **Gemini**: https://aistudio.google.com
- **OpenAI**: https://platform.openai.com
- **Anthropic**: https://console.anthropic.com
- **Ollama** (local): https://ollama.ai

Edit `.env`:

```bash
ACTIVE_PROVIDER=groq
AI_API_KEY=your_key_here
```

> **Optional model override per provider** (default in parentheses):
> `GROQ_MODEL` (`openai/gpt-oss-120b`), `GEMINI_MODEL` (`gemini-3.8-flash`), `OPENAI_MODEL` (`gpt-6-luna`),
> `ANTHROPIC_MODEL` (`claude-haiku-5-5`), `OLLAMA_MODEL` (`llama3.2`).

## Usage

> ⚠️ **Important**: local production-mode use and `pnpm link --global` require running `pnpm build` first. The `.tgz` files attached to releases already include the compiled version.

### Development mode (without building, recommended for iteration)

```bash
pnpm dev -- init --pdf ~/cv/CV.pdf --lang es
pnpm dev -- generate "Senior Python Developer at Mercado Libre - Requirements: Python, Django, PostgreSQL"
pnpm dev -- profile --show
```

### Production mode (after building)

```bash
pnpm build
node dist/main.js init --pdf ~/cv/CV.pdf --lang es
node dist/main.js generate "Senior Python Developer at Mercado Libre"

# Short equivalent
pnpm start -- init --pdf ~/cv/CV.pdf --lang es
```

### As a global CLI

From a local checkout:

```bash
pnpm build
pnpm link --global
cv init --pdf ~/cv/CV.pdf --lang es
cv generate "Senior Python Developer at Mercado Libre"
```

From a `cv-adapter-*.tgz` file downloaded from a release:

```bash
pnpm add --global ./cv-adapter-1.1.0.tgz
cv --help
cv --version
```

> The project does not publish the package to npm. `npx cv ...` is not a supported installation method.

### Initialize a profile from your PDF CV

```bash
pnpm dev -- init --pdf ~/cv/CV_Lucas_Villanueva.pdf --lang es
```

The default parser reads the PDF with regular expressions and works offline. If it misreads your layout, `--ai-parse` (on `init` and `update`) extracts the profile with the configured AI provider instead. This sends the CV text to that provider. Names, emails, titles, companies, degrees and institutions must appear in the CV text, otherwise the extraction is retried once and then rejected. `update` still shows the diff and asks for confirmation before replacing the profile.

```bash
pnpm dev -- init --pdf ~/cv/CV.pdf --ai-parse
```

### Generate a CV for a job opening

```bash
pnpm dev -- generate "Senior Python Developer at Mercado Libre - Requirements: Python, Django, PostgreSQL, 3+ years experience"
```

For long vacancies, read the text from a file instead of passing it as an argument (use one or the other, not both):

```bash
pnpm dev -- generate --file vacancy.txt --lang en
```

The command:
1. Loads your profile from `~/.cv-adapter/profile.json`
2. Prompts for the language (es/en) if `--lang` was not specified
3. Calls AI to generate a tailored CV and select and order the most relevant profile experiences and skills (experiences it leaves out are not included in the CV)
4. Shows a preview with a vacancy match score (0-100) and the vacancy keywords missing from your profile, then asks for approval (defaults to No). Missing keywords are only shown to you; they are never added to the CV
5. Prompts for the output file name
6. Generates the PDF directly and saves it in the current directory

Example output: `cv-senior-python.pdf` in your working directory. The filename is sanitized: path separators, `..` and invalid characters are removed, so the PDF is always written to the working directory.

Use `--format md` to export the approved CV as Markdown (`<name>.md`), or `--format docx` to export it as a Word document (`<name>.docx`), instead of PDF. Both have the same sections and order as the PDF, and the Word document also keeps its layout (A4, centered header, section rules, right-aligned dates), so you can edit it or upload it where a `.docx` is required:

```bash
pnpm dev -- generate --file vacancy.txt --lang en --format md
pnpm dev -- generate --file vacancy.txt --lang en --format docx
```

Without a TTY (scripts, CI), generation is refused unless `--yes` approves it explicitly. `--lang` is then required, and the file is saved as `CV-generated.pdf` (or `CV-generated.md` / `CV-generated.docx` with `--format md` / `--format docx`):

```bash
pnpm dev -- generate "Senior Python Developer" --lang en --yes
```

### Other commands

```bash
# Update the profile with a new CV (initializes it if it does not exist)
pnpm dev -- update --pdf ~/cv/new_cv.pdf

# Show the current profile (without a flag, it also displays the profile)
pnpm dev -- profile
pnpm dev -- profile --show

# Edit the profile manually through a staged file (opens $EDITOR, default: nano)
pnpm dev -- profile --edit

# Interactive mode (menu) — alias: `i`
pnpm dev -- interactive
pnpm dev -- i
```

### Safe profile updates and manual edits

`update` and `profile --edit` never overwrite the live profile before validation and approval.
Manual editing writes a protected staged copy, runs `$EDITOR` directly with the staged path as its sole argument, waits for it to exit, validates the resulting JSON, displays the deterministic field diff, and then asks whether to replace the live profile. Only an accepted edit calls the same safe replacement path used by PDF updates.

Confirmation defaults to No. In a non-interactive session, replacement is refused unless `--yes` is passed:

```bash
pnpm dev -- update --pdf ~/cv/new_cv.pdf --yes
pnpm dev -- profile --edit --yes
```

Set `EDITOR` to an editor executable, for example `export EDITOR=vim`. Editor arguments are not parsed; use an executable that waits for its editing session to close.

### Use from an MCP client

`cv mcp` starts a [Model Context Protocol](https://modelcontextprotocol.io) server over stdio, so an AI assistant (Claude Desktop, Claude Code or any MCP client) can tailor CVs from your stored profile. It exposes three tools:

| Tool | What it does |
|------|--------------|
| `preview_cv(vacancy, lang)` | Generates a CV for the vacancy and returns a preview id, the preview, the match score and the missing keywords. Writes no files. |
| `export_cv(id, format?, path?)` | Writes the previewed CV as `pdf` (default), `md` or `docx`. Call it only after you approve the preview. |
| `get_profile()` | Returns the stored profile as JSON (read-only). |

Approval works in two steps: the assistant shows you the preview, and only exports the preview id you approve. `path` sets the file name only (it is sanitized like the interactive filename); every file is written to the directory given by `--output-dir`, or to the server's working directory when the option is omitted. Previews live in memory and are lost when the server stops.

MCP clients start the server themselves, usually from a directory where your `.env` is not found, so pass the provider settings in the client configuration. Example (`claude_desktop_config.json` or a project `.mcp.json`):

```json
{
  "mcpServers": {
    "cv-adapter": {
      "command": "cv",
      "args": ["mcp", "--output-dir", "/home/you/CVs"],
      "env": {
        "ACTIVE_PROVIDER": "groq",
        "AI_API_KEY": "your_key_here"
      }
    }
  }
}
```

`cv` must be installed globally (see [As a global CLI](#as-a-global-cli)) or replaced by the absolute path to `dist/main.js` run with `node`. In MCP mode stdout carries the protocol, so progress messages go to stderr.

## Quick reference

| Command | Description |
|---------|-------------|
| `pnpm dev -- init --pdf <path>` | Create a profile from a PDF |
| `pnpm dev -- init --pdf <path> --lang <es\|en>` | Create a profile in a specific language |
| `pnpm dev -- update --pdf <path>` | Update the profile from a new PDF |
| `pnpm dev -- init --pdf <path> --ai-parse` | Parse the PDF with the AI provider (also on `update`) |
| `pnpm dev -- generate "<vacancy>"` | Generate a CV tailored to a job opening |
| `pnpm dev -- generate "<vacancy>" --lang <es\|en>` | Generate a CV in a specific language |
| `pnpm dev -- generate "<vacancy>" --lang <es\|en> --yes` | Generate without interactive approval |
| `pnpm dev -- generate --file <path>` | Read the vacancy from a file |
| `pnpm dev -- generate "<vacancy>" --format md` | Export the CV as Markdown instead of PDF |
| `pnpm dev -- generate "<vacancy>" --format docx` | Export the CV as a Word document instead of PDF |
| `pnpm dev -- profile` / `--show` | Show the current profile |
| `pnpm dev -- profile --edit` | Edit the staged profile in `$EDITOR` |
| `pnpm dev -- interactive` (alias `i`) | Interactive mode (menu) |
| `cv mcp [--output-dir <dir>]` | Start the MCP server over stdio |
| `pnpm build` | Compile TypeScript to `dist/` |
| `pnpm start -- <args>` | Run the compiled version (`node dist/main.js`) |
| `pnpm test` | Run the test suite (Vitest) |
| `pnpm test:watch` | Run tests in watch mode |
| `pnpm test:coverage` | Run tests with a coverage report |
| `pnpm typecheck` | Check production and test types |

## Project structure

The project follows **hexagonal architecture** (domain / application / infrastructure / interfaces).

```
cv-adapter/
├── src/
│   ├── domain/                           # Core entities and errors
│   │   ├── entities/                     # Profile, CVData
│   │   ├── errors/                       # DomainError and error codes
│   │   └── index.ts                      # Barrel export
│   ├── application/                      # Use cases (orchestration)
│   │   ├── commands/                     # CLI commands
│   │   │   ├── InitCommand.ts            # init
│   │   │   ├── UpdateCommand.ts          # update
│   │   │   ├── GenerateCommand.ts        # generate
│   │   │   ├── ProfileCommand.ts         # profile (show / edit)
│   │   │   └── index.ts                  # Barrel export
│   │   └── services/                     # Application services
│   │       ├── ParseProfile.ts           # PDF → Profile
│   │       ├── GenerateCV.ts             # Profile + vacancy → CVData
│   │       ├── GenerateTailoredCV.ts     # Headless generate → approve → render
│   │       ├── AutoApproveCVReview.ts    # Approval used by --yes
│   │       ├── FormatCVPreview.ts        # Text preview shown before approval
│   │       ├── ProfileDiff.ts            # Profile changes shown before update
│   │       ├── ResolveVacancy.ts         # Vacancy from argument or --file
│   │       ├── SanitizeFilename.ts       # Safe output filenames
│   │       ├── ReportCommandError.ts     # Error reporting at the entry point
│   │       └── index.ts                  # Barrel export
│   ├── interfaces/                       # Contracts (ports)
│   │   ├── IAIProvider.ts                # Provider contract
│   │   ├── IParser.ts                    # Parser contract
│   │   ├── IProfileExtractor.ts          # AI profile extraction contract (--ai-parse)
│   │   ├── CVDocumentGenerator.ts        # Document generator contract + output formats
│   │   ├── IPDFGenerator.ts              # PDF generator contract
│   │   ├── IProfileRepository.ts         # Persistence contract
│   │   ├── GeneratedCVReview.ts          # Approval of the generated CV
│   │   ├── UpdateConfirmation.ts         # Confirmation of profile updates
│   │   ├── GeneratePrompts.ts            # Language and filename prompts
│   │   ├── FileReader.ts / FileWriter.ts # File access
│   │   └── Logger.ts                     # Logging interface
│   ├── infrastructure/                   # Adapters
│   │   ├── ai/                           # Providers + base
│   │   │   ├── base.ts                   # BaseAIProvider (validation, retries, timeout)
│   │   │   ├── OpenAICompatibleProvider.ts # Shared Chat Completions client (Groq, OpenAI)
│   │   │   ├── GroqAI.ts
│   │   │   ├── GeminiAI.ts
│   │   │   ├── OpenAI.ts
│   │   │   ├── AnthropicAI.ts
│   │   │   ├── OllamaAI.ts
│   │   │   ├── createAIProvider.ts       # Provider factory
│   │   │   ├── PromptBuilder.ts          # Prompt construction (tailoring and profile extraction)
│   │   │   └── schemas.ts                # Zod and JSON schemas of the AI responses
│   │   ├── config/                       # AppConfig (loads .env values)
│   │   ├── confirmation/                 # Inquirer approval and update confirmation
│   │   ├── prompts/                      # Readline language and filename prompts
│   │   ├── process/                      # EditorProcess ($EDITOR)
│   │   ├── files/                        # NodeFileReader, NodeFileWriter
│   │   ├── parsers/                      # PDFParser
│   │   ├── pdf/                          # PDFGenerator, CVDataToPdfmakeConverter
│   │   ├── markdown/                     # CVMarkdownGenerator (--format md)
│   │   ├── docx/                         # CVDocxGenerator (--format docx)
│   │   ├── repositories/                 # JSONProfileRepository
│   │   ├── mcp/                          # CvMcpServer (cv mcp: preview_cv, export_cv, get_profile)
│   │   └── CVSectionLabels.ts            # Section titles shared by PDF, Markdown and Word
│   ├── types/                            # TypeScript declarations (ambient)
│   └── main.ts                           # Entry point (loads config, wires adapters)
├── test-data/                        # Mock data for tests
├── tests/                            # Tests (unit + integration)
│   ├── unit/
│   ├── integration/
│   └── helpers/
├── .github/
│   └── workflows/
│       ├── ci.yml                    # Tests + build in PRs
│       └── release.yml               # Publishes tgz files for v* tags
├── package.json
├── tsconfig.json
└── .env.example
```

## Development

### Tests

```bash
pnpm test              # Full suite (Vitest)
pnpm test:watch        # Watch mode
pnpm test:coverage     # With a coverage report
pnpm typecheck         # Production and test types
```

### Path aliases

`tsconfig.json` defines the following aliases (resolved by `tsx` in development and `tsc` in builds):

```ts
import { Profile } from '@domain/entities/Profile';
import { GenerateCV } from '@application/services/GenerateCV';
import type { IAIProvider } from '@interfaces/IAIProvider';
import { GroqAI } from '@infrastructure/ai/GroqAI';
```

Available aliases: `@domain/*`, `@application/*`, `@interfaces/*`, `@infrastructure/*`.

### Build

```bash
pnpm build             # tsc → dist/
```

Output: `dist/main.js` (executable with `node`, `pnpm start`, or the `cv` command after installing or linking the package).

`pnpm build` first removes any existing `dist/`. The release package includes only compiled JavaScript, metadata, the README, and the license; it does not include source files, tests, environment files, or local data.

## Requirements

- **Node.js ^20.19 or >=22.12** (required by the current toolchain; ES2022 target)
- **pnpm 10.26.0** (https://pnpm.io)
- API key for one of the supported providers

## Troubleshooting

**"No profile found" error**

Run this first: `pnpm dev -- init --pdf ~/path/to/your/cv.pdf`

**`cv` linked from a local checkout fails with "dist/main.js not found"**

Run `pnpm build` before `pnpm link --global`. Release `.tgz` files already contain `dist/`.

**AI errors**

- Verify that `AI_API_KEY` is correctly configured in `.env`
- Confirm that `ACTIVE_PROVIDER` is one of: `groq`, `gemini`, `openai`, `anthropic`, `ollama`
- For Ollama, make sure `ollama serve` is running on the default port
- 429 and 5xx responses are retried automatically (up to 3 attempts with exponential backoff, honoring `Retry-After`). If they persist, try `groq` (free and fast) or adjust the model through `*_MODEL`
- Each request times out after 120 seconds; if it keeps timing out, configure a faster model through `*_MODEL`

**PDF parsing fails**

Make sure the PDF has selectable text (not a scanned image). `pdf-parse` does not perform OCR.

**Skills are missing or in the wrong category**

The AI only selects and orders skills that already exist in your profile; categories come from the profile. Fix them with `cv profile --edit`, then regenerate the CV.

**`cv profile --edit` opens nano and I do not like it**

Set the `EDITOR` environment variable to your preferred editor: `export EDITOR=vim`.

## Contributing

PRs are welcome. For large changes:

1. Open an issue first describing the change
2. Fork + branch (`feature/...` or `fix/...`)
3. Make sure `pnpm typecheck`, `pnpm test`, and `pnpm build` pass
4. Maintain the hexagonal architecture — new sources/sinks belong in `infrastructure/`, and new use cases belong in `application/`

## License

[MIT](LICENSE)
