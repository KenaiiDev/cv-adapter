import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createMockProfile } from '../helpers/mockData.ts';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tsxCli = fileURLToPath(import.meta.resolve('tsx/cli'));
const cliEntry = path.join(projectRoot, 'src/main.ts');

type ToolResult = { content: Array<{ type: string; text?: string }>; isError?: boolean };

describe('cv mcp over stdio', () => {
  let home: string;
  let client: Client;

  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), 'cv-mcp-home-'));
  });

  afterEach(async () => {
    await client?.close();
    await rm(home, { recursive: true, force: true });
  });

  async function connect(cwd = projectRoot): Promise<void> {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [tsxCli, cliEntry, 'mcp', '--output-dir', home],
      cwd,
      env: { PATH: process.env.PATH ?? '', HOME: home },
      stderr: 'pipe',
    });
    client = new Client({ name: 'integration-test', version: '1.0.0' });
    await client.connect(transport);
  }

  it('speaks the protocol on stdout and lists the CV tools', async () => {
    await connect();

    const { tools } = await client.listTools();

    expect(client.getServerVersion()?.name).toBe('cv-adapter');
    expect(tools.map((tool) => tool.name).sort()).toEqual(['export_cv', 'get_profile', 'preview_cv']);
  }, 30_000);

  it('keeps stdout protocol-only when a .env file is loaded from the working directory', async () => {
    await writeFile(path.join(home, '.env'), 'ACTIVE_PROVIDER=groq\nAI_API_KEY=test-key\n');
    await connect(home);

    const { tools } = await client.listTools();
    const result = (await client.callTool({ name: 'get_profile', arguments: {} })) as ToolResult;

    expect(tools).toHaveLength(3);
    expect(result.isError).toBe(true);
  }, 30_000);

  it('returns the stored profile and reports a missing one as a tool error', async () => {
    await connect();

    const missing = (await client.callTool({ name: 'get_profile', arguments: {} })) as ToolResult;
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain('PROFILE_NOT_FOUND');

    const profile = createMockProfile();
    await mkdir(path.join(home, '.cv-adapter'), { recursive: true });
    await writeFile(path.join(home, '.cv-adapter', 'profile.json'), JSON.stringify(profile));

    const stored = (await client.callTool({ name: 'get_profile', arguments: {} })) as ToolResult;
    expect(stored.isError).toBeFalsy();
    expect(JSON.parse(stored.content[0].text ?? '')).toEqual(profile);
  }, 30_000);
});
