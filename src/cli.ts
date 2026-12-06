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
    process.stderr.write(`${message}\n`);
  }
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
  const format = formatIndex === -1 ? 'markdown' : args[formatIndex + 1];

  if (formatIndex !== -1 && (!format || format.startsWith('--'))) {
    process.stderr.write('Error: --format requires a value.\n');
    process.exit(1);
    return;
  }

  if (format !== 'markdown' && format !== 'json') {
    process.stderr.write('Error: --format must be either markdown or json.\n');
    process.exit(1);
    return;
  }

  const outputIndex = args.indexOf('--output');
  const outputPath = outputIndex === -1 ? undefined : args[outputIndex + 1];

  if (outputIndex !== -1 && (!outputPath || outputPath.startsWith('--'))) {
    process.stderr.write('Error: --output requires a file path.\n');
    process.exit(1);
    return;
  }

  const repositoryPath = args[0];

  if (!repositoryPath) {
    process.stderr.write('Error: repository path is required.\n');
    process.exit(1);
    return;
  }

  const absolutePath = resolve(repositoryPath);
  const now = dependencies.now ?? (() => performance.now());

  if (!existsSync(absolutePath)) {
    process.stderr.write('Error: repository path does not exist.\n');
    process.exit(1);
    return;
  }

  if (!statSync(absolutePath).isDirectory()) {
    process.stderr.write('Error: repository path must be a directory.\n');
    process.exit(1);
    return;
  }

  const startTime = now();
  writeProgress('Scanning repository...');
  const filePaths = await dependencies.scanRepository(absolutePath);

  const files: SourceFile[] = await Promise.all(
    filePaths.map(async (filePath) => ({
      path: filePath,
      content: await readFile(resolve(absolutePath, filePath), 'utf8'),
    })),
  );

  writeProgress('Analyzing files...');
  const findings = dependencies.analyze(files);

  const apiKey = process.env.SARVAM_API_KEY;
  let reviewEngine = dependencies.reviewEngine;

  if (!reviewEngine && apiKey) {
    writeProgress('Initializing AI review...');
    reviewEngine = new ReviewEngine({
      provider: new SarvamProvider({ apiKey }),
    });
  }

  let result: ReviewResult;

  if (reviewEngine) {
    writeProgress('Running AI review...');
    result = await reviewEngine.review({ files, findings });
  } else {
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
    const report =
      format === 'json'
        ? generateJsonReport(result)
        : generateMarkdownReport(result);

    await writeFile(resolve(outputPath), `${report}\n`, 'utf8');
    return;
  }

  if (format === 'json') {
    process.stdout.write(`${generateJsonReport(result)}\n`);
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
  }
}
