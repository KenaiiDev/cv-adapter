import { describe, expect, it, vi } from 'vitest';
import { stderrLogger } from '../../../src/interfaces/Logger.ts';

describe('stderrLogger', () => {
  it('writes every level to stderr and nothing to stdout', () => {
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});

    stderrLogger.log('progress');
    stderrLogger.warn('warning');
    stderrLogger.error('failure');

    expect(stdout).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
    expect(stderr.mock.calls).toEqual([['progress'], ['warning'], ['failure']]);
  });
});
