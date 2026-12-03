import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tsxCli = fileURLToPath(import.meta.resolve('tsx/cli'));
const cliEntry = path.join(projectRoot, 'src/main.ts');

async function runCli(args: string[], environment: NodeJS.ProcessEnv = process.env) {
  return execFileAsync(process.execPath, [tsxCli, cliEntry, ...args], {
    cwd: projectRoot,
    encoding: 'utf8',
    env: environment,
  });
}

describe('CLI process boundary', () => {
  it('prints help through the source entry point', async () => {
    const result = await runCli(['--help']);

    expect(result.stdout).toContain('Usage: cv [options] [command]');
    expect(result.stdout).toContain('init');
    expect(result.stderr).toBe('');
  });

  it('prints the package version', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8'),
    ) as { version: string };

    const result = await runCli(['--version']);

    expect(result.stdout.trim()).toBe(packageJson.version);
    expect(result.stderr).toBe('');
  });

  it('rejects an unknown command with a diagnostic', async () => {
    await expect(runCli(['unknown'])).rejects.toMatchObject({
      code: 1,
      stdout: '',
      stderr: expect.stringContaining("error: unknown command 'unknown'"),
    });
  });

  it('documents reading the vacancy from a file', async () => {
    const result = await runCli(['generate', '--help']);

    expect(result.stdout).toContain('--file <path>');
    expect(result.stdout).toContain('[vacancy]');
  });

  it('documents the output format option', async () => {
    const result = await runCli(['generate', '--help']);

    expect(result.stdout).toContain('--format <pdf|md|docx>');
  });

  it('rejects generate without a vacancy before loading the profile', async () => {
    await expect(runCli(['generate', '--yes', '--lang', 'en'])).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('GENERATE_VACANCY_REQUIRED'),
    });
  });

  it('rejects generate with a vacancy file that does not exist', async () => {
    await expect(runCli(['generate', '--file', 'does-not-exist.txt', '--yes', '--lang', 'en'])).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('Could not read the vacancy file: does-not-exist.txt'),
    });
  });

  it('rejects init without the required PDF option', async () => {
    await expect(runCli(['init'])).rejects.toMatchObject({
      code: 1,
      stdout: '',
      stderr: expect.stringContaining(
        "error: required option '--pdf <path>' not specified",
      ),
    });
  });

  it('exposes explicit approval for non-interactive profile updates', async () => {
    const result = await runCli(['update', '--help']);

    expect(result.stdout).toContain('--yes');
  });

  it('exposes opt-in AI parsing for init and update', async () => {
    for (const command of ['init', 'update']) {
      const result = await runCli([command, '--help']);

      expect(result.stdout).toContain('--ai-parse');
      expect(result.stdout).toContain('Parse the PDF with AI (sends the CV text to the AI provider)');
    }
  });

  it('exposes explicit approval for generated CVs', async () => {
    const result = await runCli(['generate', '--help']);

    expect(result.stdout).toContain('--yes');
  });

  it('exposes explicit approval for staged manual profile edits', async () => {
    const result = await runCli(['profile', '--help']);

    expect(result.stdout).toContain('--edit');
    expect(result.stdout).toContain('--yes');
  });

  it('removes staged edits before exiting after a real editor failure', async () => {
    const home = await mkdtemp(path.join(tmpdir(), 'cv-adapter-cli-home-'));
    const profileDirectory = path.join(home, '.cv-adapter');
    const failingEditor = path.join(home, 'failing-editor.mjs');
    await mkdir(profileDirectory);
    await writeFile(path.join(profileDirectory, 'profile.json'), JSON.stringify({
      name: 'Current User',
      contact: { email: 'current@example.com' },
      experience: [],
      education: [],
      skills: [],
      languages: [],
      updated_at: '2024-01-01',
    }));
    await writeFile(failingEditor, '#!/usr/bin/env node\nprocess.exit(1);\n');
    await chmod(failingEditor, 0o755);

    try {
      await expect(runCli(['profile', '--edit', '--yes'], {
        ...process.env,
        EDITOR: failingEditor,
        HOME: home,
      })).rejects.toMatchObject({ code: 1 });

      expect((await readdir(profileDirectory)).filter(entry => entry.startsWith('.profile-edit-')))
        .toEqual([]);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });

  it('reports a command failure once and exits with code 1', async () => {
    const home = await mkdtemp(path.join(tmpdir(), 'cv-adapter-cli-home-'));

    try {
      const failure = await runCli(['profile', '--show'], { ...process.env, HOME: home })
        .then(() => undefined, (error: { code: number; stderr: string }) => error);

      expect(failure?.code).toBe(1);
      expect(failure?.stderr.match(/Code: PROFILE_NOT_FOUND/g)).toHaveLength(1);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });
});
