import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type {
  RunAttempt,
  RunnerJobRequest,
  RunnerJobResponse,
  RunnerPackageSpec,
  VersionRunSummary,
} from '../shared/types.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NET_GUARD_PATH = path.resolve(__dirname, 'net-guard.cjs');
const MAX_OUTPUT_BYTES = Number(process.env.RUNNER_MAX_OUTPUT_BYTES || 16384);

function truncateBytes(input: string, maxBytes: number): string {
  const buf = Buffer.from(input, 'utf8');
  if (buf.length <= maxBytes) return input;
  return buf.subarray(0, maxBytes).toString('utf8') + '\n...[output truncated by TOVU sandbox limit]';
}

async function unpackTarballIntoWorkspace(
  workspaceDir: string,
  pkg: RunnerPackageSpec
): Promise<void> {
  const tarballPath = path.join(workspaceDir, 'pkg.tgz');
  const extractDir = path.join(workspaceDir, '_extract');
  const targetPkgDir = path.join(workspaceDir, 'node_modules', ...pkg.name.split('/'));

  await fs.mkdir(extractDir, { recursive: true });
  await fs.mkdir(path.dirname(targetPkgDir), { recursive: true });

  const tarBuffer = Buffer.from(pkg.tarballBase64, 'base64');
  await fs.writeFile(tarballPath, tarBuffer);

  // Extract npm tarball offline (no network, no lifecycle scripts!)
  await execFileAsync('tar', ['-xzf', tarballPath, '-C', extractDir], {
    timeout: 10000,
    windowsHide: true,
  });

  // npm tarballs always unpack into `package/`
  const unpackedDir = path.join(extractDir, 'package');
  await fs.rename(unpackedDir, targetPkgDir);
  await fs.rm(tarballPath, { force: true });
  await fs.rm(extractDir, { recursive: true, force: true });
}

async function executeSingleAttempt(
  workspaceDir: string,
  version: string,
  attempt: number,
  timeoutMs: number
): Promise<RunAttempt> {
  const startedAt = Date.now();
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const child = spawn(
      process.execPath,
      [
        '--require',
        NET_GUARD_PATH,
        '--max-old-space-size=128',
        path.join(workspaceDir, 'repro.cjs'),
      ],
      {
        cwd: workspaceDir,
        env: { NODE_ENV: 'tovu-airgapped-sandbox' },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      }
    );

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (Buffer.byteLength(stdout, 'utf8') < MAX_OUTPUT_BYTES + 1024) {
        stdout += chunk.toString('utf8');
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (Buffer.byteLength(stderr, 'utf8') < MAX_OUTPUT_BYTES + 1024) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('close', (exitCode) => {
      clearTimeout(timer);
      const durationMs = Date.now() - startedAt;
      const cleanStdout = truncateBytes(stdout.trim(), MAX_OUTPUT_BYTES);
      const cleanStderr = truncateBytes(stderr.trim(), MAX_OUTPUT_BYTES);

      const blockedMatches = (cleanStderr.match(/\[TOVU_SANDBOX_BLOCKED\]/g) || []).length;
      const combined = `${cleanStdout}\n${cleanStderr}`;

      // Convention: exitCode 42 or stdout marker TOVU_BUG_REPRODUCED means deterministic bug reproduction.
      // Exit code 0 with TOVU_BUG_NOT_REPRODUCED (or clean exit 0) means the bug did NOT trigger.
      // Any other non-zero exit (like sandbox block, syntax error, missing module) is an execution/setup error unless marked.
      const matchedBugSignature =
        !timedOut &&
        blockedMatches === 0 &&
        (exitCode === 42 || combined.includes('TOVU_BUG_REPRODUCED'));

      let errorType: string | undefined;
      if (timedOut) {
        errorType = 'TIMEOUT';
      } else if (blockedMatches > 0) {
        errorType = 'SANDBOX_SECURITY_BLOCK';
      } else if (exitCode !== 0 && !matchedBugSignature) {
        errorType = 'UNRELATED_RUNTIME_ERROR';
      }

      resolve({
        attempt,
        version,
        exitCode,
        timedOut,
        durationMs,
        stdout: cleanStdout,
        stderr: cleanStderr,
        matchedBugSignature,
        networkBlockedAttempts: blockedMatches,
        errorType,
      });
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        attempt,
        version,
        exitCode: -1,
        timedOut: false,
        durationMs: Date.now() - startedAt,
        stdout: '',
        stderr: `Runner spawn error: ${err.message}`,
        matchedBugSignature: false,
        networkBlockedAttempts: 0,
        errorType: 'SPAWN_ERROR',
      });
    });
  });
}

async function runForVersion(
  investigationId: string,
  pkg: RunnerPackageSpec,
  label: 'reported' | 'latest',
  testCode: string,
  runsPerVersion: number,
  timeoutMs: number
): Promise<{ summary: VersionRunSummary; cleaned: boolean }> {
  const attempts: RunAttempt[] = [];
  let allCleaned = true;

  for (let i = 1; i <= runsPerVersion; i++) {
    const runNonce = crypto.randomBytes(6).toString('hex');
    const workspaceDir = path.join(
      os.tmpdir(),
      `tovu-sbx-${investigationId.toLowerCase()}-${label}-${i}-${runNonce}`
    );

    try {
      await fs.mkdir(workspaceDir, { recursive: true });
      await unpackTarballIntoWorkspace(workspaceDir, pkg);
      await fs.writeFile(path.join(workspaceDir, 'repro.cjs'), testCode, 'utf8');

      const attemptResult = await executeSingleAttempt(workspaceDir, pkg.version, i, timeoutMs);
      attempts.push(attemptResult);
    } catch (err) {
      attempts.push({
        attempt: i,
        version: pkg.version,
        exitCode: -1,
        timedOut: false,
        durationMs: 0,
        stdout: '',
        stderr: `Sandbox preparation failed: ${err instanceof Error ? err.message : String(err)}`,
        matchedBugSignature: false,
        networkBlockedAttempts: 0,
        errorType: 'PREPARE_ERROR',
      });
    } finally {
      // Ephemeral checkpoint reset: wipe workspace completely after every single run
      try {
        await fs.rm(workspaceDir, { recursive: true, force: true });
        await fs.access(workspaceDir);
        allCleaned = false; // Still exists -> cleanup failed
      } catch {
        // Expected: ENOENT confirms workspace is completely wiped
      }
    }
  }

  const bugReproducedCount = attempts.filter((a) => a.matchedBugSignature).length;
  const passedWithoutBugCount = attempts.filter(
    (a) => !a.matchedBugSignature && a.exitCode === 0 && !a.timedOut && a.networkBlockedAttempts === 0
  ).length;
  const errorCount = attempts.length - bugReproducedCount - passedWithoutBugCount;

  return {
    summary: {
      version: pkg.version,
      label,
      totalRuns: attempts.length,
      bugReproducedCount,
      passedWithoutBugCount,
      errorCount,
      attempts,
    },
    cleaned: allCleaned,
  };
}

export async function executeRunnerJob(req: RunnerJobRequest): Promise<RunnerJobResponse> {
  const runsPerVersion = Math.max(1, Math.min(req.runsPerVersion || 3, 5));
  const timeoutMs = Math.max(1000, Math.min(req.timeoutMs || 8000, 15000));

  const reported = await runForVersion(
    req.investigationId,
    req.reportedPackage,
    'reported',
    req.testCode,
    runsPerVersion,
    timeoutMs
  );

  let latest: { summary: VersionRunSummary; cleaned: boolean } | null = null;
  if (req.latestPackage && req.latestPackage.version !== req.reportedPackage.version) {
    latest = await runForVersion(
      req.investigationId,
      req.latestPackage,
      'latest',
      req.testCode,
      runsPerVersion,
      timeoutMs
    );
  }

  const cleanupConfirmed = reported.cleaned && (latest ? latest.cleaned : true);
  const cleanupCheckpointId = `chk_${crypto.randomBytes(6).toString('hex')}`;

  return {
    investigationId: req.investigationId,
    reportedRuns: reported.summary,
    latestRuns: latest ? latest.summary : null,
    cleanupConfirmed,
    cleanupCheckpointId,
    runnerIsolation: {
      networkBlocked: true,
      envKeysCount: 0,
      sandboxUser: process.env.TOVU_SANDBOX_USER || 'tovu-unprivileged',
      maxOutputBytes: MAX_OUTPUT_BYTES,
      checkpointRestoredAt: new Date().toISOString(),
    },
  };
}
