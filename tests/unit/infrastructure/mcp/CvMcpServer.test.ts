import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createCvMcpServer } from '../../../../src/infrastructure/mcp/CvMcpServer.ts';
import type { IAIProvider } from '../../../../src/interfaces/IAIProvider.ts';
import type { IProfileRepository } from '../../../../src/interfaces/IProfileRepository.ts';
import type { CVDocumentGenerator, OutputFormat } from '../../../../src/interfaces/CVDocumentGenerator.ts';
import type { FileWriter } from '../../../../src/interfaces/FileWriter.ts';
import type { Logger } from '../../../../src/interfaces/Logger.ts';
import { createMockCVData, createMockProfile } from '../../../helpers/mockData.ts';

type ToolResult = { content: Array<{ type: string; text?: string }>; isError?: boolean };

const OUTPUT_DIR = path.resolve('/tmp/cv-mcp-output');

describe('CV MCP server', () => {
  let repository: MockProxy<IProfileRepository>;
  let aiProvider: MockProxy<IAIProvider>;
  let generators: Record<OutputFormat, MockProxy<CVDocumentGenerator>>;
  let fileWriter: MockProxy<FileWriter>;
  let logger: MockProxy<Logger>;
  let client: Client;

  const profile = createMockProfile();
  const cvData = createMockCVData({
    match: { score: 82, missing_keywords: ['Kubernetes', 'GraphQL'] },
  });

  async function call(name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
    return (await client.callTool({ name, arguments: args })) as ToolResult;
  }

  function text(result: ToolResult): string {
    return result.content.map((block) => block.text ?? '').join('\n');
  }

  function previewId(result: ToolResult): string {
    const match = /Preview ID: (\S+)/.exec(text(result));
    if (!match) throw new Error(`No preview id in: ${text(result)}`);
    return match[1];
  }

  beforeEach(async () => {
    repository = mock<IProfileRepository>();
    aiProvider = mock<IAIProvider>();
    generators = {
      pdf: mock<CVDocumentGenerator>(),
      md: mock<CVDocumentGenerator>(),
      docx: mock<CVDocumentGenerator>(),
    };
    fileWriter = mock<FileWriter>();
    logger = mock<Logger>();

    repository.load.mockResolvedValue(profile);
    aiProvider.getProviderName.mockReturnValue('test');
    aiProvider.generateCV.mockResolvedValue(cvData);
    generators.pdf.generate.mockResolvedValue(Buffer.from('pdf'));
    generators.md.generate.mockResolvedValue(Buffer.from('md'));
    generators.docx.generate.mockResolvedValue(Buffer.from('docx'));
    fileWriter.write.mockResolvedValue();

    let nextId = 0;
    const server = createCvMcpServer({
      repository,
      aiProviderFactory: () => aiProvider,
      documentGenerators: generators,
      fileWriter,
      outputDir: OUTPUT_DIR,
      version: '9.9.9',
      logger,
      createId: () => `preview-${++nextId}`,
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(clientTransport);
  });

  it('exposes preview_cv, export_cv and get_profile', async () => {
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual(['export_cv', 'get_profile', 'preview_cv']);
  });

  describe('preview_cv', () => {
    it('returns an id, the preview, the match score and the missing keywords without writing files', async () => {
      const result = await call('preview_cv', { vacancy: 'Senior TypeScript developer', lang: 'en' });

      expect(result.isError).toBeFalsy();
      expect(previewId(result)).toBe('preview-1');
      expect(text(result)).toContain('Generated CV preview');
      expect(text(result)).toContain(cvData.name);
      expect(text(result)).toContain('Score: 82/100');
      expect(text(result)).toContain('Missing keywords: Kubernetes, GraphQL');
      expect(aiProvider.generateCV).toHaveBeenCalledWith(profile, 'Senior TypeScript developer', 'en');
      expect(fileWriter.write).not.toHaveBeenCalled();
      for (const generator of Object.values(generators)) {
        expect(generator.generate).not.toHaveBeenCalled();
      }
    });

    it('reports a missing profile as a tool error with its suggestion', async () => {
      repository.load.mockResolvedValue(null);

      const result = await call('preview_cv', { vacancy: 'Any role', lang: 'es' });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('No profile found');
      expect(text(result)).toContain('PROFILE_NOT_FOUND');
      expect(text(result)).toContain('cv init --pdf');
      expect(aiProvider.generateCV).not.toHaveBeenCalled();
    });

    it('rejects a language other than es or en', async () => {
      const result = await call('preview_cv', { vacancy: 'Any role', lang: 'fr' });

      expect(result.isError).toBe(true);
      expect(aiProvider.generateCV).not.toHaveBeenCalled();
    });

    it('reports AI failures as tool errors', async () => {
      aiProvider.generateCV.mockRejectedValue(new Error('provider down'));

      const result = await call('preview_cv', { vacancy: 'Any role', lang: 'es' });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('provider down');
    });

    it('sends progress logs to the injected logger', async () => {
      await call('preview_cv', { vacancy: 'Any role', lang: 'es' });

      expect(logger.log).toHaveBeenCalled();
    });
  });

  describe('export_cv', () => {
    it('renders the approved preview in its language and writes it to the output directory', async () => {
      const id = previewId(await call('preview_cv', { vacancy: 'Role', lang: 'es' }));

      const result = await call('export_cv', { id, format: 'docx', path: 'acme-cv' });

      const expectedPath = path.join(OUTPUT_DIR, 'acme-cv.docx');
      expect(result.isError).toBeFalsy();
      expect(text(result)).toContain(expectedPath);
      expect(generators.docx.generate).toHaveBeenCalledWith(cvData, 'es');
      expect(fileWriter.write).toHaveBeenCalledWith(expectedPath, Buffer.from('docx'));
    });

    it('defaults to PDF and the default filename', async () => {
      const id = previewId(await call('preview_cv', { vacancy: 'Role', lang: 'en' }));

      const result = await call('export_cv', { id });

      const expectedPath = path.join(OUTPUT_DIR, 'CV-generated.pdf');
      expect(result.isError).toBeFalsy();
      expect(generators.pdf.generate).toHaveBeenCalledWith(cvData, 'en');
      expect(fileWriter.write).toHaveBeenCalledWith(expectedPath, Buffer.from('pdf'));
    });

    it.each([
      '../../etc/passwd',
      '/etc/passwd',
      '..\\..\\win',
      'a/../../b',
      '....//....//x',
      'C:\\Windows\\x',
      '.',
    ])('keeps the file inside the output directory for path %j', async (requested) => {
      const id = previewId(await call('preview_cv', { vacancy: 'Role', lang: 'en' }));

      await call('export_cv', { id, format: 'md', path: requested });

      const [writtenPath] = fileWriter.write.mock.calls[0];
      expect(path.dirname(writtenPath)).toBe(OUTPUT_DIR);
      expect(writtenPath.endsWith('.md')).toBe(true);
    });

    it('rejects an unknown preview id without writing anything', async () => {
      const result = await call('export_cv', { id: 'missing' });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('PREVIEW_NOT_FOUND');
      expect(text(result)).toContain('preview_cv');
      expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it('rejects an unsupported format', async () => {
      const id = previewId(await call('preview_cv', { vacancy: 'Role', lang: 'en' }));

      const result = await call('export_cv', { id, format: 'odt' });

      expect(result.isError).toBe(true);
      expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it('reports write failures as tool errors', async () => {
      const id = previewId(await call('preview_cv', { vacancy: 'Role', lang: 'en' }));
      fileWriter.write.mockRejectedValue(new Error('disk full'));

      const result = await call('export_cv', { id });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('disk full');
    });
  });

  describe('get_profile', () => {
    it('returns the stored profile as JSON', async () => {
      const result = await call('get_profile');

      expect(result.isError).toBeFalsy();
      expect(JSON.parse(text(result))).toEqual(profile);
    });

    it('reports a missing profile as a tool error', async () => {
      repository.load.mockResolvedValue(null);

      const result = await call('get_profile');

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('PROFILE_NOT_FOUND');
    });
  });
});
