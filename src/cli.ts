import { existsSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { scanRepository as defaultScanRepository } from './scanner/scanRepository.js';
import type { Finding } from './analyzer/finding.js';
import type { SourceFile } from './analyzer/sourceFile.js';
import { analyze as defaultAnalyze } from './analyzer/analyze.js';
import { dangerousHtmlRule } from './analyzer/rules/dangerousHtml.js';
import { hardcodedSecretRule } from './analyzer/rules/hardcodedSecret.js';
import { unsafeLinkRule } from './analyzer/rules/unsafeLink.js';
import type { ReviewEngine as ReviewEngineType } from './review/reviewEngine.js';
import type { ReviewResult } from './review/reviewEngine.js';
import { generateMarkdownReport } from './reporting/markdownReporter.js';
import { SarvamProvider } from './ai/sarvamProvider.js';
import { ReviewEngine } from './review/reviewEngine.js';
import { generateJsonReport } from './reporting/jsonReporter.js';
import { generateTerminalReport } from './reporting/terminalReporter.js';

type CLIDependencies = {
  scanRepository: typeof defaultScanRepository;
  analyze: (files: SourceFile[]) => Finding[];
  reviewEngine?: Pick<ReviewEngineType, 'review'>;
  now?: () => number;
};

function writeProgress(message: string): void {
  if (process.stderr.isTTY) {
    process.stderr.write(`${sanitizeDiagnostic(message)}\n`);
  }
}

function sanitizeDiagnostic(message: string): string {
  const apiKey = process.env.SARVAM_API_KEY;

  return message
    .replaceAll(apiKey ?? '', apiKey ? '[REDACTED]' : '')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
}

function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return sanitizeDiagnostic(message);
}

function exitWithError(message: string): never {
  process.stderr.write(`Error: ${sanitizeDiagnostic(message)}\n`);
  process.exit(1);
}

function writeNotice(message: string): void {
  process.stderr.write(`${sanitizeDiagnostic(message)}\n`);
}

function writeAIState(message: string): void {
  if (process.stderr.isTTY) {
    writeProgress(message);
  } else {
    writeNotice(message);
  }
}

function completionSummary(result: ReviewResult): string {
  return `Scan complete · ${result.filesScanned} ${result.filesScanned === 1 ? 'file' : 'files'} · ${result.findings.length} ${result.findings.length === 1 ? 'finding' : 'findings'} · ${(result.durationMs / 1000).toFixed(2)}s`;
}

export async function runCLI(
  args: string[],
  dependencies: CLIDependencies = {
    scanRepository: defaultScanRepository,
    analyze: (files) =>
      defaultAnalyze(files, [
        dangerousHtmlRule,
        hardcodedSecretRule,
        unsafeLinkRule,
      ]),
  },
): Promise<void> {
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(
      [
        'Sudeshi Code Review',
        '',
        'Usage:',
        '  sudeshi-code-review <repository-path> [options]',
        '  sudeshi-code-review --help',
        '  sudeshi-code-review --version',
        '',
        'Options:',
        '  -h, --help           Show this help message',
        '  -v, --version        Show the installed version',
        '  --format <format>    Report format: markdown or json (default: markdown)',
        '  --output <path>      Save the report to a file instead of stdout',
        '',
        'Examples:',
        '  sudeshi-code-review ./my-app',
        '  sudeshi-code-review ./my-app --format json',
        '  sudeshi-code-review ./my-app --format json --output report.json',
        '',
        'Environment:',
        '  SARVAM_API_KEY       Optional API key for AI-assisted review',
        '  NO_COLOR            Disable terminal colors when set',
        '',
      ].join('\n'),
    );
    return;
  }

  if (args.includes('--version') || args.includes('-v')) {
    const packageJson = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version: string };

    process.stdout.write(`${packageJson.version}\n`);
    return;
  }

  const formatIndex = args.indexOf('--format');
  const outputIndex = args.indexOf('--output');
  const optionValueIndexes = new Set<number>();
  if (formatIndex !== -1) optionValueIndexes.add(formatIndex + 1);
  if (outputIndex !== -1) optionValueIndexes.add(outputIndex + 1);

  const supportedOptions = new Set([
    '--help',
    '-h',
    '--version',
    '-v',
    '--format',
    '--output',
  ]);
  const unsupportedOption = args.find(
    (argument, index) =>
      argument.startsWith('-') &&
      !supportedOptions.has(argument) &&
      !optionValueIndexes.has(index),
  );

  if (unsupportedOption) {
    exitWithError(
      `unsupported option "${unsupportedOption}". Run with --help to see supported options.`,
    );
  }

  const format = formatIndex === -1 ? 'markdown' : args[formatIndex + 1];

  if (formatIndex !== -1 && (!format || format.startsWith('--'))) {
    exitWithError('--format requires a value. Use "markdown" or "json".');
  }

  if (format !== 'markdown' && format !== 'json') {
    exitWithError(
      `unsupported report format "${format}". Use "markdown" or "json".`,
    );
  }

  const outputPath = outputIndex === -1 ? undefined : args[outputIndex + 1];

  if (outputIndex !== -1 && (!outputPath || outputPath.startsWith('--'))) {
    exitWithError('--output requires a file path.');
  }

  const repositoryPath = args[0];

  if (!repositoryPath) {
    exitWithError('repository path is required. Run with --help for usage.');
  }

  const absolutePath = resolve(repositoryPath);
  const now = dependencies.now ?? (() => performance.now());

  if (!existsSync(absolutePath)) {
    exitWithError(
      `repository path does not exist: "${absolutePath}". Check the path and try again.`,
    );
  }

  let repositoryIsDirectory: boolean;
  try {
    repositoryIsDirectory = statSync(absolutePath).isDirectory();
  } catch (error) {
    const details = describeError(error);
    exitWithError(
      `could not access repository path "${absolutePath}"${details ? `: ${details}` : ''}. Check the path and your permissions.`,
    );
  }

  if (!repositoryIsDirectory) {
    exitWithError(`repository path must be a directory: "${absolutePath}".`);
  }

  const startTime = now();
  writeProgress('Scanning repository...');
  let filePaths: string[];
  try {
    filePaths = await dependencies.scanRepository(absolutePath);
  } catch (error) {
    const details = describeError(error);
    exitWithError(
      `failed to scan repository "${absolutePath}"${details ? `: ${details}` : ''}. Check that the path is readable and try again.`,
    );
  }

  writeProgress('Reading source files...');
  let files: SourceFile[];
  try {
    files = await Promise.all(
      filePaths.map(async (filePath) => {
        const absoluteFilePath = resolve(absolutePath, filePath);
        try {
          return {
            path: filePath,
            content: await readFile(absoluteFilePath, 'utf8'),
          };
        } catch (error) {
          const details = describeError(error);
          throw new Error(
            `failed to read source file "${absoluteFilePath}"${details ? `: ${details}` : ''}. Check file permissions and try again.`,
            { cause: error },
          );
        }
      }),
    );
  } catch (error) {
    exitWithError(describeError(error));
  }

  writeProgress('Analyzing files...');
  let findings: Finding[];
  try {
    findings = dependencies.analyze(files);
  } catch (error) {
    const details = describeError(error);
    exitWithError(
      `failed to analyze files in "${absolutePath}"${details ? `: ${details}` : ''}. Check the source files and try again.`,
    );
  }

  const apiKey = process.env.SARVAM_API_KEY;
  let reviewEngine = dependencies.reviewEngine;

  if (!reviewEngine && apiKey) {
    writeAIState('Initializing AI review...');
    try {
      reviewEngine = new ReviewEngine({
        provider: new SarvamProvider({ apiKey }),
      });
    } catch (error) {
      const details = describeError(error);
      exitWithError(
        `failed to initialize AI review${details ? `: ${details}` : ''}. Check your AI configuration and try again.`,
      );
    }
  }

  let result: ReviewResult;

  if (reviewEngine) {
    writeAIState('Running AI review...');
    try {
      result = await reviewEngine.review({ files, findings });
    } catch (error) {
      const details = describeError(error);
      exitWithError(
        `AI review failed${details ? `: ${details}` : ''}. Check your API key and network connection, then try again.`,
      );
    }
    writeAIState('AI review completed.');
  } else {
    if (!process.stdout.isTTY || outputPath || format === 'json') {
      writeAIState('AI review skipped: SARVAM_API_KEY is not configured.');
    }
    result = {
      findings,
      filesScanned: files.length,
      durationMs: 0,
    };
  }

  result = {
    ...result,
    durationMs: Math.max(0, now() - startTime),
  };

  writeProgress('Generating report...');

  if (outputPath) {
    const absoluteOutputPath = resolve(outputPath);
    const report =
      format === 'json'
        ? generateJsonReport(result)
        : generateMarkdownReport(result);

    try {
      await writeFile(absoluteOutputPath, `${report}\n`, 'utf8');
    } catch (error) {
      const details = describeError(error);
      exitWithError(
        `failed to write report to "${absoluteOutputPath}"${details ? `: ${details}` : ''}. Check the destination path and your write permissions.`,
      );
    }
    writeNotice(
      `${completionSummary(result)}. Report written to "${absoluteOutputPath}".`,
    );
    return;
  }

  if (format === 'json') {
    process.stdout.write(`${generateJsonReport(result)}\n`);
    writeProgress(completionSummary(result));
    return;
  }

  if (process.stdout.isTTY) {
    process.stdout.write(
      `${generateTerminalReport(result, {
        aiReviewConfigured: Boolean(reviewEngine),
      })}\n`,
    );
  } else {
    process.stdout.write(`${generateMarkdownReport(result)}\n`);
    writeProgress(completionSummary(result));
  }
}
