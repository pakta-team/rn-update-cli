/**
 * [INPUT]: 读取 cli.json 并调用真实命令行解析器。
 * [OUTPUT]: 验证调用方显式参数与缺省参数。
 * [POS]: 在打包编排前锁定参数语义。
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import { describe, expect, test } from 'bun:test';
import cliConfig from '../cli.json';

const cliArguments: {
  parse: (
    config: Record<string, unknown>,
    argv: string[],
  ) => { command: string; options: Record<string, unknown>; args: string[] };
} = require('cli-arguments');

describe('cli.json options', () => {
  test('Harmony lets Expo resolve the project entry unless explicitly overridden', () => {
    const parse = (...args: string[]) =>
      cliArguments.parse(cliConfig, [
        'bundle',
        '--platform',
        'harmony',
        ...args,
      ]).options;
    expect(parse()).not.toHaveProperty('entryFile');
    expect(parse('--entryFile', 'custom.ts').entryFile).toBe('custom.ts');
  });

  test('bundle accepts Sentry source map upload options', () => {
    const parsed = cliArguments.parse(cliConfig, [
      'bundle',
      '--sentry-release',
      'com.example@1.0.0+1+pakta:hash',
      '--sentry-dist',
      'pakta:hash',
    ]);

    expect(parsed.command).toBe('bundle');
    expect(parsed.options).toEqual(
      expect.objectContaining({
        'sentry-release': 'com.example@1.0.0+1+pakta:hash',
        'sentry-dist': 'pakta:hash',
      }),
    );
  });
});
