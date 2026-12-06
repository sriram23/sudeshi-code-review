import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Finding } from './analyzer/finding.js';
describe('CLI', () => {
  it('requires a repository path', async () => {
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(() => runCLI([])).rejects.toThrow('process.exit called');
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('repository path'),
      );
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
    }
  });
  it('accepts a repository path', async () => {
    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));

    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(runCLI([repositoryPath])).resolves.toBeUndefined();
      expect(writeError).toHaveBeenCalledWith(
        'AI review skipped: SARVAM_API_KEY is not configured.\n',
      );
      expect(exit).not.toHaveBeenCalled();
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it('reports an error when the repository path does not exist', async () => {
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(() =>
        runCLI(['./this-path-should-not-exist-12345']),
      ).rejects.toThrow('process.exit called');
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('does not exist'),
      );
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
    }
  });
  it('rejects a file path instead of a directory', async () => {
    const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const filePath = join(repositoryPath, 'package.json');
    writeFileSync(filePath, '{}');

    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(() => runCLI([filePath])).rejects.toThrow(
        'process.exit called',
      );
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('must be a directory'),
      );
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it('scans the repository when given a valid directory', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const scanRepository = vi.fn().mockReturnValue([]);
    const analyze = vi.fn().mockReturnValue([]);

    try {
      const { runCLI } = await import('./cli.js');

      runCLI([repositoryPath], {
        scanRepository,
        analyze,
      });

      expect(scanRepository).toHaveBeenCalledWith(resolve(repositoryPath));
      // expect(scanRepository).toHaveBeenCalledWith(repositoryPath);
    } finally {
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it('analyzes the files returned by the scanner', async () => {
    const { mkdtempSync, mkdirSync, rmSync, writeFileSync } =
      await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const sourceContent = 'const value = 1;';

    mkdirSync(join(repositoryPath, 'src'));
    writeFileSync(join(repositoryPath, 'src', 'example.ts'), sourceContent);

    const files = [
      {
        path: 'src/example.ts',
        content: sourceContent,
      },
    ];

    const scanRepository = vi.fn().mockResolvedValue(['src/example.ts']);
    const analyze = vi.fn().mockReturnValue([]);

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([repositoryPath], { scanRepository, analyze });

      expect(analyze).toHaveBeenCalledWith(files);
    } finally {
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it('passes the analyzer findings to the ReviewEngine', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const finding: Finding = {
      id: 'finding-1',
      category: 'security',
      severity: 'high',
      confidence: 1,
      file: 'src/example.ts',
      line: 1,
      rule: 'dangerous-html',
      message: 'Potentially dangerous HTML',
      requiresAIReview: false,
    };

    const scanRepository = vi.fn().mockResolvedValue([]);
    const analyze = vi.fn().mockReturnValue([finding]);
    const review = vi.fn().mockResolvedValue({
      findings: [finding],
      filesScanned: 0,
      durationMs: 1,
    });

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([repositoryPath], {
        scanRepository,
        analyze,
        reviewEngine: { review },
      });

      expect(review).toHaveBeenCalledWith({
        files: [],
        findings: [finding],
      });
    } finally {
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it('writes the Markdown report to stdout after review', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    const scanRepository = vi.fn().mockResolvedValue([]);
    const analyze = vi.fn().mockReturnValue([]);
    const reviewEngine = {
      review: vi.fn().mockResolvedValue({
        findings: [],
        filesScanned: 0,
        durationMs: 1,
      }),
    };

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([repositoryPath], {
        scanRepository,
        analyze,
        reviewEngine,
      });

      expect(writeOutput).toHaveBeenCalledWith(
        expect.stringContaining('# Sudeshi Code Review'),
      );
    } finally {
      writeOutput.mockRestore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it('writes a Markdown report without a ReviewEngine', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    const scanRepository = vi.fn().mockResolvedValue([]);
    const analyze = vi.fn().mockReturnValue([]);

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([repositoryPath], { scanRepository, analyze });

      expect(writeOutput).toHaveBeenCalledWith(
        expect.stringContaining('# Sudeshi Code Review'),
      );
    } finally {
      writeOutput.mockRestore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('uses AI review when SARVAM_API_KEY is configured', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    const originalApiKey = process.env.SARVAM_API_KEY;
    process.env.SARVAM_API_KEY = 'test-api-key';

    try {
      const { runCLI } = await import('./cli.js');

      const review = vi.fn().mockResolvedValue({
        findings: [],
        filesScanned: 0,
        durationMs: 1,
      });

      await runCLI([repositoryPath], {
        scanRepository: vi.fn().mockResolvedValue([]),
        analyze: vi.fn().mockReturnValue([]),
        reviewEngine: { review },
      });

      expect(review).toHaveBeenCalled();
    } finally {
      if (originalApiKey === undefined) {
        delete process.env.SARVAM_API_KEY;
      } else {
        process.env.SARVAM_API_KEY = originalApiKey;
      }

      writeOutput.mockRestore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('uses Sarvam AI when SARVAM_API_KEY is configured', async () => {
    const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    writeFileSync(
      join(repositoryPath, 'config.ts'),
      "const apiKey = 'test-source-secret';",
    );

    const originalApiKey = process.env.SARVAM_API_KEY;
    process.env.SARVAM_API_KEY = 'test-sarvam-key';
    const originalStderrIsTTY = Object.getOwnPropertyDescriptor(
      process.stderr,
      'isTTY',
    );
    Object.defineProperty(process.stderr, 'isTTY', {
      configurable: true,
      value: true,
    });
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);

    const response = {
      valid: true,
      severity: 'low',
      confidence: 0.9,
      reason: 'Reviewed the finding.',
      recommendation: 'Use an environment variable.',
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        [
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  content: JSON.stringify(response),
                },
              },
            ],
          })}`,
          '',
          'data: [DONE]',
          '',
        ].join('\n'),
        {
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream',
          },
        },
      ),
    );

    vi.stubGlobal('fetch', fetchMock);

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([repositoryPath]);

      expect(fetchMock).toHaveBeenCalledOnce();

      const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];

      expect(new Headers(options.headers).get('api-subscription-key')).toBe(
        'test-sarvam-key',
      );
      const progressMessages = writeError.mock.calls.map(([message]) =>
        String(message),
      );
      expect(progressMessages).toContain('Initializing AI review...\n');
      expect(progressMessages).toContain('Running AI review...\n');
      expect(progressMessages).toContain('AI review completed.\n');
    } finally {
      if (originalApiKey === undefined) {
        delete process.env.SARVAM_API_KEY;
      } else {
        process.env.SARVAM_API_KEY = originalApiKey;
      }

      vi.unstubAllGlobals();
      writeError.mockRestore();
      if (originalStderrIsTTY) {
        Object.defineProperty(process.stderr, 'isTTY', originalStderrIsTTY);
      } else {
        Reflect.deleteProperty(process.stderr, 'isTTY');
      }
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it('does not call Sarvam AI when SARVAM_API_KEY is absent', async () => {
    const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));

    const originalApiKey = process.env.SARVAM_API_KEY;
    const originalStderrIsTTY = Object.getOwnPropertyDescriptor(
      process.stderr,
      'isTTY',
    );
    const originalStdoutIsTTY = Object.getOwnPropertyDescriptor(
      process.stdout,
      'isTTY',
    );
    Object.defineProperty(process.stderr, 'isTTY', {
      configurable: true,
      value: true,
    });
    Object.defineProperty(process.stdout, 'isTTY', {
      configurable: true,
      value: false,
    });
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    delete process.env.SARVAM_API_KEY;

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    try {
      writeFileSync(
        join(repositoryPath, 'config.ts'),
        "const apiKey = 'test-source-secret';",
      );

      const { runCLI } = await import('./cli.js');
      await runCLI([repositoryPath]);

      expect(fetchMock).not.toHaveBeenCalled();
      expect(writeError).toHaveBeenCalledWith(
        'AI review skipped: SARVAM_API_KEY is not configured.\n',
      );
    } finally {
      if (originalApiKey === undefined) {
        delete process.env.SARVAM_API_KEY;
      } else {
        process.env.SARVAM_API_KEY = originalApiKey;
      }

      vi.unstubAllGlobals();
      writeError.mockRestore();
      if (originalStderrIsTTY) {
        Object.defineProperty(process.stderr, 'isTTY', originalStderrIsTTY);
      } else {
        Reflect.deleteProperty(process.stderr, 'isTTY');
      }
      if (originalStdoutIsTTY) {
        Object.defineProperty(process.stdout, 'isTTY', originalStdoutIsTTY);
      } else {
        Reflect.deleteProperty(process.stdout, 'isTTY');
      }
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it('propagates Sarvam HTTP errors when AI review is configured', async () => {
    const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));

    const originalApiKey = process.env.SARVAM_API_KEY;
    process.env.SARVAM_API_KEY = 'test-sarvam-key';
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    const fetchMock = vi.fn().mockResolvedValue(
      new Response('Unauthorized', {
        status: 401,
        statusText: 'test-sarvam-key leaked Bearer ai-bearer-secret',
      }),
    );

    vi.stubGlobal('fetch', fetchMock);

    try {
      writeFileSync(
        join(repositoryPath, 'config.ts'),
        "const apiKey = 'test-source-secret';",
      );

      const { runCLI } = await import('./cli.js');

      await expect(runCLI([repositoryPath])).rejects.toThrow(
        'process.exit called',
      );

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining(
          'AI review failed: Sarvam API request failed: 401 [REDACTED] leaked Bearer [REDACTED]',
        ),
      );
      expect(
        writeError.mock.calls.map(([message]) => String(message)).join(''),
      ).not.toContain('test-sarvam-key');
      expect(
        writeError.mock.calls.map(([message]) => String(message)).join(''),
      ).not.toContain('ai-bearer-secret');
      expect(
        writeError.mock.calls.filter(([message]) =>
          String(message).startsWith('Error:'),
        ),
      ).toHaveLength(1);
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      if (originalApiKey === undefined) {
        delete process.env.SARVAM_API_KEY;
      } else {
        process.env.SARVAM_API_KEY = originalApiKey;
      }

      vi.unstubAllGlobals();
      writeError.mockRestore();
      exit.mockRestore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it.each(['--help', '-h'])('prints help using %s', async (flag) => {
    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([flag]);

      const output = writeOutput.mock.calls
        .map(([chunk]) => String(chunk))
        .join('');

      expect(output).toContain('Usage:');
      expect(output).toContain('--format <format>');
      expect(output).toContain('Examples:');
    } finally {
      writeOutput.mockRestore();
    }
  });

  it.each(['--version', '-v'])(
    'prints the installed version using %s',
    async (flag) => {
      const packageJson = JSON.parse(
        readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
      ) as { version: string };

      const writeOutput = vi
        .spyOn(process.stdout, 'write')
        .mockImplementation(() => true);

      try {
        const { runCLI } = await import('./cli.js');

        await runCLI([flag]);

        expect(writeOutput).toHaveBeenCalledTimes(1);
        expect(writeOutput).toHaveBeenCalledWith(`${packageJson.version}\n`);
      } finally {
        writeOutput.mockRestore();
      }
    },
  );

  it('writes a JSON report to stdout when --format json is specified', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([repositoryPath, '--format', 'json'], {
        scanRepository: vi.fn().mockResolvedValue([]),
        analyze: vi.fn().mockReturnValue([]),
        now: vi.fn().mockReturnValueOnce(10).mockReturnValueOnce(42),
      });

      const output = writeOutput.mock.calls
        .map(([chunk]) => String(chunk))
        .join('');

      expect(() => JSON.parse(output)).not.toThrow();
      expect(JSON.parse(output)).toMatchObject({
        findings: [],
        filesScanned: 0,
        durationMs: 32,
      });
    } finally {
      writeOutput.mockRestore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('saves a Markdown report when --output is specified', async () => {
    const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const repositoryPath = join(temporaryDirectory, 'repo');
    const outputPath = join(temporaryDirectory, 'report.md');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(repositoryPath);

    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([repositoryPath, '--output', outputPath], {
        scanRepository: vi.fn().mockResolvedValue([]),
        analyze: vi.fn().mockReturnValue([]),
      });

      expect(readFileSync(outputPath, 'utf8')).toContain(
        '# Sudeshi Code Review',
      );
      expect(writeOutput).not.toHaveBeenCalled();
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining(`Report written to "${resolve(outputPath)}".`),
      );
    } finally {
      writeOutput.mockRestore();
      writeError.mockRestore();
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  });

  it('saves a JSON report when --format json and --output are specified', async () => {
    const { mkdtempSync, readFileSync, rmSync, mkdirSync } =
      await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');

    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const repositoryPath = join(temporaryDirectory, 'repo');
    const outputPath = join(temporaryDirectory, 'report.json');

    mkdirSync(repositoryPath);

    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI(
        [repositoryPath, '--format', 'json', '--output', outputPath],
        {
          scanRepository: vi.fn().mockResolvedValue([]),
          analyze: vi.fn().mockReturnValue([]),
          now: vi.fn().mockReturnValueOnce(20).mockReturnValueOnce(20),
        },
      );

      const report = JSON.parse(readFileSync(outputPath, 'utf8'));

      expect(report).toEqual({
        findings: [],
        filesScanned: 0,
        durationMs: 0,
      });

      expect(writeOutput).not.toHaveBeenCalled();
    } finally {
      writeOutput.mockRestore();
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  });

  it('rejects --format without a value', async () => {
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(() => runCLI(['--format'])).rejects.toThrow(
        'process.exit called',
      );

      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('--format requires a value'),
      );
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
    }
  });

  it('rejects unsupported report formats', async () => {
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(() =>
        runCLI(['--format', 'xml', 'some-repository']),
      ).rejects.toThrow('process.exit called');

      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('unsupported report format "xml"'),
      );
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
    }
  });

  it('rejects unsupported options with a help hint', async () => {
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(runCLI(['some-repository', '--unknown'])).rejects.toThrow(
        'process.exit called',
      );
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('unsupported option "--unknown"'),
      );
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('Run with --help'),
      );
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
    }
  });

  it('reports report-write failures with destination context', async () => {
    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const originalApiKey = process.env.SARVAM_API_KEY;
    process.env.SARVAM_API_KEY = 'write-secret-key';
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(
        runCLI(
          [
            repositoryPath,
            '--output',
            join(repositoryPath, 'write-secret-key', 'report.json'),
          ],
          {
            scanRepository: vi.fn().mockResolvedValue([]),
            analyze: vi.fn().mockReturnValue([]),
            reviewEngine: {
              review: vi.fn().mockResolvedValue({
                findings: [],
                filesScanned: 0,
                durationMs: 0,
              }),
            },
          },
        ),
      ).rejects.toThrow('process.exit called');

      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('failed to write report to'),
      );
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('Check the destination path'),
      );
      expect(writeOutput).not.toHaveBeenCalled();
      const diagnostic = writeError.mock.calls
        .map(([message]) => String(message))
        .join('');
      expect(diagnostic).toContain('[REDACTED]');
      expect(diagnostic).not.toContain('write-secret-key');
      expect(
        writeError.mock.calls.filter(([message]) =>
          String(message).startsWith('Error:'),
        ),
      ).toHaveLength(1);
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      writeOutput.mockRestore();
      exit.mockRestore();
      if (originalApiKey === undefined) {
        delete process.env.SARVAM_API_KEY;
      } else {
        process.env.SARVAM_API_KEY = originalApiKey;
      }
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('reports scan failures with actionable context', async () => {
    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const originalApiKey = process.env.SARVAM_API_KEY;
    process.env.SARVAM_API_KEY = 'scan-secret-key';
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(
        runCLI([repositoryPath], {
          scanRepository: vi
            .fn()
            .mockRejectedValue(
              new Error('EACCES scan-secret-key Bearer scan-bearer-secret'),
            ),
          analyze: vi.fn().mockReturnValue([]),
        }),
      ).rejects.toThrow('process.exit called');

      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('failed to scan repository'),
      );
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('Check that the path is readable'),
      );
      const diagnostic = writeError.mock.calls
        .map(([message]) => String(message))
        .join('');
      expect(diagnostic).toContain('[REDACTED]');
      expect(diagnostic).toContain('Bearer [REDACTED]');
      expect(diagnostic).not.toContain('scan-secret-key');
      expect(diagnostic).not.toContain('scan-bearer-secret');
      expect(
        writeError.mock.calls.filter(([message]) =>
          String(message).startsWith('Error:'),
        ),
      ).toHaveLength(1);
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
      if (originalApiKey === undefined) {
        delete process.env.SARVAM_API_KEY;
      } else {
        process.env.SARVAM_API_KEY = originalApiKey;
      }
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('reports deterministic analysis failures with redacted actionable context', async () => {
    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const originalApiKey = process.env.SARVAM_API_KEY;
    process.env.SARVAM_API_KEY = 'analysis-secret-key';
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(
        runCLI([repositoryPath], {
          scanRepository: vi.fn().mockResolvedValue([]),
          analyze: vi.fn().mockImplementation(() => {
            throw new Error(
              'analysis-secret-key Bearer analysis-bearer-secret',
            );
          }),
        }),
      ).rejects.toThrow('process.exit called');

      const diagnostic = writeError.mock.calls
        .map(([message]) => String(message))
        .join('');
      expect(diagnostic).toContain('failed to analyze files');
      expect(diagnostic).toContain('Check the source files and try again');
      expect(diagnostic).toContain('[REDACTED]');
      expect(diagnostic).toContain('Bearer [REDACTED]');
      expect(diagnostic).not.toContain('analysis-secret-key');
      expect(diagnostic).not.toContain('analysis-bearer-secret');
      expect(
        writeError.mock.calls.filter(([message]) =>
          String(message).startsWith('Error:'),
        ),
      ).toHaveLength(1);
      expect(exit).toHaveBeenCalledOnce();
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
      if (originalApiKey === undefined) {
        delete process.env.SARVAM_API_KEY;
      } else {
        process.env.SARVAM_API_KEY = originalApiKey;
      }
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('reports source read failures with the file path', async () => {
    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const originalApiKey = process.env.SARVAM_API_KEY;
    process.env.SARVAM_API_KEY = 'read-secret-key';
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(
        runCLI([repositoryPath], {
          scanRepository: vi.fn().mockResolvedValue(['src/read-secret-key.ts']),
          analyze: vi.fn().mockReturnValue([]),
        }),
      ).rejects.toThrow('process.exit called');

      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('failed to read source file'),
      );
      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('Check file permissions and try again'),
      );
      const diagnostic = writeError.mock.calls
        .map(([message]) => String(message))
        .join('');
      expect(diagnostic).toContain('[REDACTED]');
      expect(diagnostic).not.toContain('read-secret-key');
      expect(writeError).toHaveBeenCalledOnce();
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
      if (originalApiKey === undefined) {
        delete process.env.SARVAM_API_KEY;
      } else {
        process.env.SARVAM_API_KEY = originalApiKey;
      }
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('rejects --output without a file path', async () => {
    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);

    try {
      const { runCLI } = await import('./cli.js');

      await expect(() =>
        runCLI(['some-repository', '--output']),
      ).rejects.toThrow('process.exit called');

      expect(writeError).toHaveBeenCalledWith(
        expect.stringContaining('--output requires a file path'),
      );
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      writeError.mockRestore();
      exit.mockRestore();
    }
  });
  it('writes progress messages to stderr when running in a TTY', async () => {
    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const originalIsTTY = Object.getOwnPropertyDescriptor(
      process.stderr,
      'isTTY',
    );

    Object.defineProperty(process.stderr, 'isTTY', {
      configurable: true,
      value: true,
    });

    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([repositoryPath, '--format', 'json'], {
        scanRepository: vi.fn().mockResolvedValue([]),
        analyze: vi.fn().mockReturnValue([]),
        reviewEngine: {
          review: vi.fn().mockResolvedValue({
            findings: [],
            filesScanned: 0,
            durationMs: 1,
          }),
        },
        now: vi.fn().mockReturnValueOnce(100).mockReturnValueOnce(110),
      });

      expect(writeError.mock.calls.map(([chunk]) => String(chunk))).toEqual([
        'Scanning repository...\n',
        'Reading source files...\n',
        'Analyzing files...\n',
        'Running AI review...\n',
        'AI review completed.\n',
        'Generating report...\n',
        'Scan complete · 0 files · 0 findings · 0.01s\n',
      ]);

      const output = writeOutput.mock.calls
        .map(([chunk]) => String(chunk))
        .join('');

      expect(() => JSON.parse(output)).not.toThrow();
    } finally {
      writeError.mockRestore();
      writeOutput.mockRestore();

      if (originalIsTTY) {
        Object.defineProperty(process.stderr, 'isTTY', originalIsTTY);
      } else {
        Reflect.deleteProperty(process.stderr, 'isTTY');
      }

      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
  it('keeps JSON clean and reports AI state when stderr is not a TTY', async () => {
    const repositoryPath = mkdtempSync(join(tmpdir(), 'sudeshi-review-'));
    const originalIsTTY = Object.getOwnPropertyDescriptor(
      process.stderr,
      'isTTY',
    );

    Object.defineProperty(process.stderr, 'isTTY', {
      configurable: true,
      value: false,
    });

    const writeError = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    const writeOutput = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    try {
      const { runCLI } = await import('./cli.js');

      await runCLI([repositoryPath, '--format', 'json'], {
        scanRepository: vi.fn().mockResolvedValue([]),
        analyze: vi.fn().mockReturnValue([]),
      });

      expect(writeError).toHaveBeenCalledWith(
        'AI review skipped: SARVAM_API_KEY is not configured.\n',
      );

      const output = writeOutput.mock.calls
        .map(([chunk]) => String(chunk))
        .join('');

      expect(() => JSON.parse(output)).not.toThrow();
    } finally {
      writeError.mockRestore();
      writeOutput.mockRestore();

      if (originalIsTTY) {
        Object.defineProperty(process.stderr, 'isTTY', originalIsTTY);
      } else {
        Reflect.deleteProperty(process.stderr, 'isTTY');
      }

      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
});
