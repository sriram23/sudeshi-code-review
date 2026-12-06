import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Finding } from './analyzer/finding.js';
import { describe, expect, it, vi } from 'vitest';
import { runCLI } from './cli.js';

function overrideTTY(stream: NodeJS.WriteStream, value: boolean): () => void {
  const originalDescriptor = Object.getOwnPropertyDescriptor(stream, 'isTTY');

  Object.defineProperty(stream, 'isTTY', {
    configurable: true,
    value,
  });

  return () => {
    if (originalDescriptor) {
      Object.defineProperty(stream, 'isTTY', originalDescriptor);
    } else {
      Reflect.deleteProperty(stream, 'isTTY');
    }
  };
}

function captureOutput(stdoutIsTTY: boolean, stderrIsTTY = false) {
  const restoreStdoutTTY = overrideTTY(process.stdout, stdoutIsTTY);
  const restoreStderrTTY = overrideTTY(process.stderr, stderrIsTTY);

  const stdoutWrite = vi
    .spyOn(process.stdout, 'write')
    .mockImplementation(() => true);

  const stderrWrite = vi
    .spyOn(process.stderr, 'write')
    .mockImplementation(() => true);

  return {
    getOutput(): string {
      return stdoutWrite.mock.calls.map(([chunk]) => String(chunk)).join('');
    },

    getError(): string {
      return stderrWrite.mock.calls.map(([chunk]) => String(chunk)).join('');
    },

    restore(): void {
      stdoutWrite.mockRestore();
      stderrWrite.mockRestore();
      restoreStdoutTTY();
      restoreStderrTTY();
    },
  };
}

function stripAnsi(value: string): string {
  // eslint-disable-next-line no-control-regex -- Match ANSI styling sequences.
  return value.replace(new RegExp('\\x1B\\[[0-9;]*m', 'g'), '');
}

function createEmptyRepository(): string {
  return mkdtempSync(join(tmpdir(), 'sudeshi-cli-reporting-'));
}

function createMultiFindingRepository(): {
  repositoryPath: string;
  filePaths: string[];
} {
  const repositoryPath = createEmptyRepository();
  const sourceDirectory = join(repositoryPath, 'src');

  mkdirSync(sourceDirectory, { recursive: true });

  const filePaths = ['src/App.tsx', 'src/Link.tsx'];

  writeFileSync(
    join(repositoryPath, filePaths[0]!),
    'export function App() { return <div />; }\n',
  );

  writeFileSync(
    join(repositoryPath, filePaths[1]!),
    'export function Link() { return <a href="#" />; }\n',
  );

  return {
    repositoryPath,
    filePaths,
  };
}

function createFindings(): Finding[] {
  return [
    {
      id: 'finding-dangerous-html',
      category: 'security',
      severity: 'high',
      confidence: 1,
      file: 'src/App.tsx',
      line: 12,
      rule: 'dangerous-html',
      message: 'Potentially dangerous HTML',
      evidence: 'dangerouslySetInnerHTML={{ __html: content }}',
      requiresAIReview: false,
    },
    {
      id: 'finding-unsafe-link',
      category: 'security',
      severity: 'medium',
      confidence: 0.95,
      file: 'src/Link.tsx',
      line: 24,
      rule: 'unsafe-link',
      message: 'A javascript: URL was detected.',
      evidence: 'href="javascript:alert(1)"',
      requiresAIReview: false,
    },
  ];
}

function createMultiFindingDependencies(filePaths: string[]) {
  return {
    scanRepository: vi.fn().mockResolvedValue(filePaths),
    analyze: vi.fn().mockReturnValue(createFindings()),
  };
}

describe('CLI reporting compatibility', () => {
  it('keeps Markdown stdout clean while reporting progress to stderr', async () => {
    const repositoryPath = createEmptyRepository();
    const captured = captureOutput(false, true);

    try {
      await runCLI([repositoryPath, '--format', 'markdown'], {
        scanRepository: vi.fn().mockResolvedValue([]),
        analyze: vi.fn().mockReturnValue([]),
        reviewEngine: {
          review: vi.fn().mockResolvedValue({
            findings: [],
            filesScanned: 0,
            durationMs: 1,
          }),
        },
        now: vi.fn().mockReturnValueOnce(0).mockReturnValueOnce(10),
      });

      expect(captured.getOutput()).toContain('# Sudeshi Code Review');
      expect(captured.getOutput()).not.toContain('Scan complete');
      expect(captured.getOutput()).not.toContain('Running AI review');
      expect(captured.getError()).toContain('Scanning repository...');
      expect(captured.getError()).toContain('Running AI review...');
      expect(captured.getError()).toContain('AI review completed.');
      expect(captured.getError()).toContain('Scan complete · 0 files');
    } finally {
      captured.restore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('times deterministic scanning and analysis before generating JSON', async () => {
    const repositoryPath = createEmptyRepository();
    const captured = captureOutput(false);
    const events: string[] = [];
    const now = vi.fn(() => {
      events.push('clock');
      return events.length === 1 ? 100 : 145;
    });

    try {
      await runCLI([repositoryPath, '--format', 'json'], {
        scanRepository: vi.fn().mockImplementation(async () => {
          events.push('scan');
          return [];
        }),
        analyze: vi.fn().mockImplementation(() => {
          events.push('analyze');
          return [];
        }),
        now,
      });

      const report = JSON.parse(captured.getOutput()) as {
        durationMs: number;
      };

      expect(report.durationMs).toBe(45);
      expect(report.durationMs).toBeGreaterThanOrEqual(0);
      expect(events).toEqual(['clock', 'scan', 'analyze', 'clock']);
      expect(now).toHaveBeenCalledTimes(2);
    } finally {
      captured.restore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('includes source-file reads within the deterministic scan duration', async () => {
    const repositoryPath = createEmptyRepository();
    const sourceDirectory = join(repositoryPath, 'src');
    mkdirSync(sourceDirectory);
    writeFileSync(join(sourceDirectory, 'example.ts'), 'const answer = 42;');

    const captured = captureOutput(false);
    const events: string[] = [];
    let clockReads = 0;
    const now = vi.fn(() => {
      clockReads += 1;
      if (clockReads === 1) {
        events.push('start');
        return 200;
      }

      expect(events).toContain('source-read');
      events.push('end');
      return 260;
    });

    try {
      await runCLI([repositoryPath, '--format', 'json'], {
        scanRepository: vi.fn().mockImplementation(async () => {
          events.push('scan');
          return ['src/example.ts'];
        }),
        analyze: vi.fn().mockImplementation((files) => {
          expect(files).toEqual([
            { path: 'src/example.ts', content: 'const answer = 42;' },
          ]);
          events.push('source-read');
          return [];
        }),
        now,
      });

      const report = JSON.parse(captured.getOutput()) as {
        durationMs: number;
      };

      expect(report.durationMs).toBe(60);
      expect(events).toEqual(['start', 'scan', 'source-read', 'end']);
      expect(now).toHaveBeenCalledTimes(2);
    } finally {
      captured.restore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('uses the same timing boundary for AI-assisted scans', async () => {
    const repositoryPath = createEmptyRepository();
    const captured = captureOutput(false);
    const events: string[] = [];
    const now = vi.fn(() => {
      events.push('clock');
      return events.length === 1 ? 20 : 94;
    });

    try {
      await runCLI([repositoryPath, '--format', 'json'], {
        scanRepository: vi.fn().mockImplementation(async () => {
          events.push('scan');
          return [];
        }),
        analyze: vi.fn().mockImplementation(() => {
          events.push('analyze');
          return [];
        }),
        reviewEngine: {
          review: vi.fn().mockImplementation(async () => {
            events.push('review');
            return { findings: [], filesScanned: 0, durationMs: 999 };
          }),
        },
        now,
      });

      const report = JSON.parse(captured.getOutput()) as {
        durationMs: number;
      };

      expect(report.durationMs).toBe(74);
      expect(events).toEqual(['clock', 'scan', 'analyze', 'review', 'clock']);
      expect(now).toHaveBeenCalledTimes(2);
    } finally {
      captured.restore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('selects Markdown output by default when stdout is not a TTY', async () => {
    const repositoryPath = createEmptyRepository();
    const captured = captureOutput(false);

    try {
      await runCLI([repositoryPath], {
        scanRepository: vi.fn().mockResolvedValue([]),
        analyze: vi.fn().mockReturnValue([]),
      });

      const output = captured.getOutput();

      expect(output).toContain('# Sudeshi Code Review');
      expect(output).toContain('No supported patterns were detected');
      expect(output).not.toContain('SUDESHI CODE REVIEW');
    } finally {
      captured.restore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('selects Markdown output when explicitly requested', async () => {
    const { repositoryPath, filePaths } = createMultiFindingRepository();
    const captured = captureOutput(false);

    try {
      await runCLI(
        [repositoryPath, '--format', 'markdown'],
        createMultiFindingDependencies(filePaths),
      );

      const output = captured.getOutput();

      expect(output).toContain('# Sudeshi Code Review');
      expect(output).toContain('dangerous-html');
      expect(output).toContain('unsafe-link');
      expect(output).not.toContain('SUDESHI CODE REVIEW');
    } finally {
      captured.restore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('selects terminal output by default when stdout is a TTY', async () => {
    const { repositoryPath, filePaths } = createMultiFindingRepository();
    const captured = captureOutput(true);

    try {
      await runCLI([repositoryPath], createMultiFindingDependencies(filePaths));

      const output = captured.getOutput();
      const plainOutput = stripAnsi(output);

      expect(plainOutput).toContain('SUDESHI CODE REVIEW');
      expect(plainOutput).toContain('[HIGH] dangerous-html');
      expect(plainOutput).toContain('[MEDIUM] unsafe-link');
      expect(plainOutput).toContain('dangerous-html');
      expect(plainOutput).toContain('unsafe-link');
      expect(plainOutput).not.toContain('# Sudeshi Code Review');
    } finally {
      captured.restore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });

  it('keeps explicit JSON output when stdout is a TTY', async () => {
    const { repositoryPath, filePaths } = createMultiFindingRepository();
    const captured = captureOutput(true);

    try {
      await runCLI(
        [repositoryPath, '--format', 'json'],
        createMultiFindingDependencies(filePaths),
      );

      const output = captured.getOutput();
      const parsed = JSON.parse(output) as {
        findings: Array<Record<string, unknown>>;
        filesScanned: number;
        durationMs: number;
        [key: string]: unknown;
      };

      expect(parsed.filesScanned).toBe(2);
      expect(parsed.findings).toHaveLength(2);
      expect(parsed.findings[0]?.rule).toBe('dangerous-html');
      expect(parsed.findings[1]?.rule).toBe('unsafe-link');

      expect(Object.keys(parsed).sort()).toEqual(
        ['findings', 'filesScanned', 'durationMs'].sort(),
      );

      expect(parsed).not.toHaveProperty('severityCounts');
      expect(parsed).not.toHaveProperty('ruleCounts');
      expect(parsed).not.toHaveProperty('remediation');

      for (const finding of parsed.findings) {
        expect(finding).not.toHaveProperty('remediation');
      }

      expect(output).not.toContain('SUDESHI CODE REVIEW');
      expect(output).not.toContain('# Sudeshi Code Review');
    } finally {
      captured.restore();
      rmSync(repositoryPath, { recursive: true, force: true });
    }
  });
});
