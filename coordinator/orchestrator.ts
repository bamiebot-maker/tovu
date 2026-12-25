import { EventEmitter } from 'node:events';
import type {
  Investigation,
  InvestigationEvent,
  RunnerJobRequest,
  RunnerJobResponse,
} from '../shared/types.js';
import {
  appendEvent,
  getInvestigation,
  listInvestigations,
  nextInvestigationId,
  saveInvestigation,
} from './db.js';
import { fetchGitHubIssue, parseGitHubIssueUrl } from '../connectors/github.js';
import { prepareNpmPackagesForRunner } from '../connectors/npm.js';
import { findPotentialDuplicates, indexInvestigationInPinecone } from '../connectors/pinecone.js';
import { analyzeGitHubIssue } from './analyzer.js';
import { inspectContentForSecurity } from './security.js';
import { buildPoliteMaintainerReply, evaluateDeterministicVerdict } from './verdict.js';
import { executeRunnerJob } from '../runner/sandbox.js';

export const sseBus = new EventEmitter();
sseBus.setMaxListeners(100);

const RUNNER_URL = process.env.RUNNER_URL?.trim()?.replace(/\/$/, '') || (process.env.VERCEL ? '' : 'http://127.0.0.1:4200');
const RUNNER_SECRET = process.env.RUNNER_SHARED_SECRET || 'tovu-local-runner-secret';

function emitEvent(
  investigationId: string,
  phase: InvestigationEvent['phase'],
  level: InvestigationEvent['level'],
  message: string
): void {
  const evt = appendEvent(investigationId, phase, level, message);
  sseBus.emit(`event:${investigationId}`, evt);
}

function updateAndBroadcast(inv: Investigation): void {
  inv.updatedAt = new Date().toISOString();
  saveInvestigation(inv);
  sseBus.emit(`state:${inv.id}`, inv);
}

export interface CreateInvestigationInput {
  issueUrl: string;
  packageName?: string;
  reportedVersion?: string;
  customTestCode?: string;
}

export async function createAndStartInvestigation(
  input: CreateInvestigationInput
): Promise<Investigation> {
  const parsed = parseGitHubIssueUrl(input.issueUrl);
  const id = nextInvestigationId();
  const now = new Date().toISOString();

  const inv: Investigation = {
    id,
    issueUrl: parsed.canonicalUrl,
    repository: parsed.repository,
    issueNumber: parsed.issueNumber,
    issueTitle: `Loading ${parsed.repository}#${parsed.issueNumber}...`,
    issueAuthor: '',
    issueState: 'unknown',
    issueBody: '',
    packageName: input.packageName?.trim() || null,
    reportedVersion: input.reportedVersion?.trim() || null,
    latestVersion: null,
    status: 'QUEUED',
    verdict: 'PENDING',
    verdictReason: 'Investigation queued.',
    securityStatus: 'NO_FLAGS',
    securityFlags: [],
    analysisMode: 'deterministic',
    extractedSummary: '',
    expectedBehavior: '',
    actualBehavior: '',
    generatedTest: '',
    reportedRuns: null,
    latestRuns: null,
    potentialDuplicates: [],
    suggestedReply: '',
    cleanupStatus: 'PENDING',
    cleanupCheckpointId: null,
    boxExport: null,
    createdAt: now,
    updatedAt: now,
    durationMs: null,
  };

  saveInvestigation(inv);
  emitEvent(id, 'QUEUED', 'info', `Investigation ${id} created for ${parsed.repository}#${parsed.issueNumber}`);

  // On Vercel serverless, await pipeline inside the request lifecycle so the function doesn't freeze before completion
  if (process.env.VERCEL) {
    await runPreExecutionPipeline(id, input);
    return getInvestigation(id) || inv;
  }

  // On persistent servers (local / Fly.io Sprite), run asynchronously so SSE streams live telemetry immediately
  void runPreExecutionPipeline(id, input);
  return inv;
}

async function runPreExecutionPipeline(
  id: string,
  input: CreateInvestigationInput
): Promise<void> {
  const startedAt = Date.now();
  const inv = getInvestigation(id);
  if (!inv) return;

  try {
    // 1. ANALYSING — Fetch live GitHub issue
    inv.status = 'ANALYSING';
    updateAndBroadcast(inv);
    emitEvent(id, 'ANALYSING', 'info', `Fetching live GitHub issue ${inv.repository}#${inv.issueNumber}...`);

    const parsed = parseGitHubIssueUrl(inv.issueUrl);
    const ghIssue = await fetchGitHubIssue(parsed);

    inv.issueTitle = ghIssue.title;
    inv.issueAuthor = ghIssue.author;
    inv.issueState = ghIssue.state;
    inv.issueBody = ghIssue.body;
    updateAndBroadcast(inv);

    emitEvent(
      id,
      'ANALYSING',
      'success',
      `Loaded "${ghIssue.title}" by @${ghIssue.author} (${ghIssue.state})`
    );

    // Check semantic duplicate memory (Pinecone or local cosine)
    const duplicates = await findPotentialDuplicates(inv, listInvestigations());
    if (duplicates.length > 0) {
      inv.potentialDuplicates = duplicates;
      emitEvent(
        id,
        'CONNECTOR',
        'info',
        `Semantic memory found ${duplicates.length} related past investigation(s) (top similarity: ${Math.round(duplicates[0].similarity * 100)}%).`
      );
      updateAndBroadcast(inv);
    }

    // Extract package, version, and generate minimal JS reproduction test
    const analysis = await analyzeGitHubIssue(ghIssue, {
      packageName: input.packageName,
      reportedVersion: input.reportedVersion,
      customTestCode: input.customTestCode,
    });

    inv.analysisMode = analysis.analysisMode;
    inv.packageName = analysis.packageName;
    inv.reportedVersion = analysis.reportedVersion;
    inv.extractedSummary = analysis.summary;
    inv.expectedBehavior = analysis.expectedBehavior;
    inv.actualBehavior = analysis.actualBehavior;
    inv.generatedTest = analysis.generatedTest;

    // 2. INSPECTING — Scan issue body + generated test for prompt injection / hostile payloads
    inv.status = 'INSPECTING';
    updateAndBroadcast(inv);
    emitEvent(id, 'INSPECTING', 'info', 'Running security & prompt-injection inspection on issue text and test script...');

    const fullIssueText = `${ghIssue.title}\n${ghIssue.body}\n${ghIssue.comments.join('\n')}`;
    const flags = inspectContentForSecurity(fullIssueText, analysis.generatedTest);
    inv.securityFlags = flags;

    if (flags.length > 0) {
      inv.securityStatus = 'FLAGGED';
      inv.status = 'NEEDS_REVIEW';
      inv.verdict = 'UNCLEAR';
      inv.verdictReason = `Security inspector flagged ${flags.length} suspicious pattern(s): ${flags.map((f) => f.category).join(', ')}. Execution paused pending human approval.`;
      inv.durationMs = Date.now() - startedAt;
      updateAndBroadcast(inv);

      emitEvent(
        id,
        'SECURITY',
        'warn',
        `SECURITY GATE TRIGGERED: ${flags.length} flag(s) detected (${flags.map((f) => f.id).join(', ')}). Awaiting explicit human approval before touching Runner Sprite.`
      );
      return;
    }

    emitEvent(id, 'SECURITY', 'success', 'Security inspection passed with 0 flags.');

    if (!analysis.sufficientInformation || !analysis.packageName || !analysis.generatedTest) {
      inv.status = 'INSUFFICIENT_INFORMATION';
      inv.verdict = 'UNCLEAR';
      inv.verdictReason =
        analysis.insufficientReason || 'Issue lacks sufficient information to build a deterministic JS test.';
      inv.suggestedReply = buildPoliteMaintainerReply({
        issueAuthor: inv.issueAuthor,
        packageName: inv.packageName || inv.repository,
        reportedVersion: inv.reportedVersion || 'unknown',
        latestVersion: null,
        evaluation: {
          verdict: 'UNCLEAR',
          reason: inv.verdictReason,
          fixedInLatest: false,
          stillPresentInLatest: false,
        },
      });
      inv.durationMs = Date.now() - startedAt;
      updateAndBroadcast(inv);
      emitEvent(id, 'INSUFFICIENT_INFORMATION', 'warn', inv.verdictReason);
      return;
    }

    // Proceed straight into isolated Runner execution
    await executeApprovedInvestigation(id, startedAt);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    inv.status = 'EXECUTION_FAILED';
    inv.verdict = 'UNCLEAR';
    inv.verdictReason = `Investigation failed before execution: ${msg}`;
    inv.durationMs = Date.now() - startedAt;
    updateAndBroadcast(inv);
    emitEvent(id, 'EXECUTION_FAILED', 'error', msg);
  }
}

export async function approveAndExecuteInvestigation(
  id: string,
  action: 'approve' | 'quarantine'
): Promise<Investigation> {
  const inv = getInvestigation(id);
  if (!inv) {
    throw new Error(`Investigation ${id} not found.`);
  }
  if (inv.status !== 'NEEDS_REVIEW') {
    throw new Error(`Investigation ${id} is in state ${inv.status} and does not require review.`);
  }

  if (action === 'quarantine') {
    inv.securityStatus = 'QUARANTINED';
    inv.status = 'COMPLETED';
    inv.verdict = 'UNCLEAR';
    inv.verdictReason = 'Quarantined by reviewer due to suspicious or hostile content. Code was never executed.';
    inv.cleanupStatus = 'CONFIRMED';
    updateAndBroadcast(inv);
    emitEvent(id, 'SECURITY', 'warn', 'Investigation QUARANTINED by human reviewer. Runner was never invoked.');
    return inv;
  }

  inv.securityStatus = 'APPROVED_BY_HUMAN';
  updateAndBroadcast(inv);
  emitEvent(
    id,
    'SECURITY',
    'warn',
    'Human reviewer approved execution inside air-gapped Runner Sprite (outbound network blocked, 0 keys).'
  );

  if (process.env.VERCEL) {
    await executeApprovedInvestigation(id, Date.now());
    return getInvestigation(id) || inv;
  }

  void executeApprovedInvestigation(id, Date.now());
  return inv;
}

async function executeApprovedInvestigation(id: string, startedAt: number): Promise<void> {
  const inv = getInvestigation(id);
  if (!inv || !inv.packageName || !inv.generatedTest) return;

  try {
    // 3. PREPARING — Coordinator downloads real npm tarballs so Runner stays 100% air-gapped
    inv.status = 'PREPARING';
    updateAndBroadcast(inv);
    emitEvent(
      id,
      'PREPARING',
      'info',
      `Coordinator downloading real npm tarballs for "${inv.packageName}" (reported: ${inv.reportedVersion || 'latest'}) so Runner stays offline...`
    );

    const prepared = await prepareNpmPackagesForRunner(inv.packageName, inv.reportedVersion);
    inv.reportedVersion = prepared.resolvedReportedVersion;
    inv.latestVersion = prepared.resolvedLatestVersion;
    updateAndBroadcast(inv);

    emitEvent(
      id,
      'PREPARING',
      'success',
      prepared.latestPackage
        ? `Prepared ${inv.packageName}@${prepared.resolvedReportedVersion} and latest @${prepared.resolvedLatestVersion}.`
        : `Prepared ${inv.packageName}@${prepared.resolvedReportedVersion} (already latest version).`
    );

    // 4. EXECUTING — Send job to Isolated Runner Sprite
    inv.status = 'EXECUTING';
    updateAndBroadcast(inv);
    emitEvent(
      id,
      'RUNNER',
      'info',
      `Dispatching 3x isolated runs per version to air-gapped Runner Sprite (${RUNNER_URL})...`
    );

    const runnerReq: RunnerJobRequest = {
      investigationId: inv.id,
      packageName: inv.packageName,
      testCode: inv.generatedTest,
      runsPerVersion: 3,
      timeoutMs: Number(process.env.RUNNER_TIMEOUT_MS || 8000),
      reportedPackage: prepared.reportedPackage,
      latestPackage: prepared.latestPackage,
    };

    let runnerData: RunnerJobResponse;
    if (RUNNER_URL) {
      const runnerRes = await fetch(`${RUNNER_URL}/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tovu-runner-secret': RUNNER_SECRET,
        },
        body: JSON.stringify(runnerReq),
        signal: AbortSignal.timeout(45000),
      });

      if (!runnerRes.ok) {
        throw new Error(`Runner Sprite returned HTTP ${runnerRes.status}: ${await runnerRes.text()}`);
      }
      runnerData = (await runnerRes.json()) as RunnerJobResponse;
    } else {
      emitEvent(
        id,
        'RUNNER',
        'info',
        'Executing inside isolated child-process sandbox (air-gapped net-guard, stripped env, /tmp ephemeral wipe)...'
      );
      runnerData = await executeRunnerJob(runnerReq);
    }
    inv.reportedRuns = runnerData.reportedRuns;
    inv.latestRuns = runnerData.latestRuns;
    inv.cleanupCheckpointId = runnerData.cleanupCheckpointId;
    inv.cleanupStatus = runnerData.cleanupConfirmed ? 'CONFIRMED' : 'FAILED';

    emitEvent(
      id,
      'RUNNER',
      'info',
      `Reported v${runnerData.reportedRuns.version}: ${runnerData.reportedRuns.bugReproducedCount}/${runnerData.reportedRuns.totalRuns} reproduced, ${runnerData.reportedRuns.passedWithoutBugCount}/${runnerData.reportedRuns.totalRuns} passed.`
    );

    if (runnerData.latestRuns) {
      emitEvent(
        id,
        'RUNNER',
        'info',
        `Latest v${runnerData.latestRuns.version}: ${runnerData.latestRuns.bugReproducedCount}/${runnerData.latestRuns.totalRuns} reproduced, ${runnerData.latestRuns.passedWithoutBugCount}/${runnerData.latestRuns.totalRuns} passed.`
      );
    }

    const blockedTotal =
      runnerData.reportedRuns.attempts.reduce((s, a) => s + a.networkBlockedAttempts, 0) +
      (runnerData.latestRuns?.attempts.reduce((s, a) => s + a.networkBlockedAttempts, 0) || 0);

    if (blockedTotal > 0) {
      emitEvent(
        id,
        'SECURITY',
        'warn',
        `Air-gap guard actively intercepted ${blockedTotal} outbound network / privileged API attempt(s) inside Runner!`
      );
    }

    emitEvent(
      id,
      'CLEANUP',
      runnerData.cleanupConfirmed ? 'success' : 'error',
      runnerData.cleanupConfirmed
        ? `Runner workspace wiped & restored to clean checkpoint ${runnerData.cleanupCheckpointId}.`
        : `Runner cleanup verification failed for checkpoint ${runnerData.cleanupCheckpointId}.`
    );

    // 5. EVALUATING — Deterministic Verdict Engine (pure code)
    inv.status = 'EVALUATING';
    updateAndBroadcast(inv);

    const evaluation = evaluateDeterministicVerdict(runnerData.reportedRuns, runnerData.latestRuns);
    inv.verdict = evaluation.verdict;
    inv.verdictReason = evaluation.reason;
    inv.suggestedReply = buildPoliteMaintainerReply({
      issueAuthor: inv.issueAuthor,
      packageName: inv.packageName,
      reportedVersion: inv.reportedVersion,
      latestVersion: inv.latestVersion,
      evaluation,
    });

    inv.status = runnerData.cleanupConfirmed ? 'COMPLETED' : 'CLEANUP_FAILED';
    inv.durationMs = Date.now() - startedAt;
    updateAndBroadcast(inv);

    emitEvent(
      id,
      inv.status,
      inv.verdict === 'REPRODUCED' ? 'success' : inv.verdict === 'NOT_REPRODUCED' ? 'info' : 'warn',
      `Deterministic Verdict: ${inv.verdict} — ${inv.verdictReason}`
    );

    // Index in Pinecone memory if configured
    void indexInvestigationInPinecone(inv);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    inv.status = 'EXECUTION_FAILED';
    inv.verdict = 'UNCLEAR';
    inv.verdictReason = `Execution failed: ${msg}`;
    inv.durationMs = Date.now() - startedAt;
    updateAndBroadcast(inv);
    emitEvent(id, 'EXECUTION_FAILED', 'error', msg);
  }
}
