export type InvestigationStatus =
  | 'QUEUED'
  | 'ANALYSING'
  | 'INSPECTING'
  | 'NEEDS_REVIEW'
  | 'PREPARING'
  | 'EXECUTING'
  | 'EVALUATING'
  | 'COMPLETED'
  | 'INSUFFICIENT_INFORMATION'
  | 'UNSUPPORTED_PROJECT'
  | 'EXECUTION_FAILED'
  | 'CLEANUP_FAILED';

export type Verdict = 'REPRODUCED' | 'NOT_REPRODUCED' | 'UNCLEAR' | 'PENDING';

export type SecurityStatus = 'NO_FLAGS' | 'FLAGGED' | 'APPROVED_BY_HUMAN' | 'QUARANTINED';

export type CleanupStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';

export interface SecurityFlag {
  id: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  category:
    | 'PROMPT_INJECTION'
    | 'SHELL_EXECUTION'
    | 'NETWORK_EXFILTRATION'
    | 'FILESYSTEM_ACCESS'
    | 'OBFUSCATION'
    | 'CREDENTIAL_PROBE';
  pattern: string;
  snippet: string;
  reason: string;
}

export interface RunAttempt {
  attempt: number;
  version: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  stdout: string;
  stderr: string;
  matchedBugSignature: boolean;
  networkBlockedAttempts: number;
  errorType?: string;
}

export interface VersionRunSummary {
  version: string;
  label: 'reported' | 'latest';
  totalRuns: number;
  bugReproducedCount: number;
  passedWithoutBugCount: number;
  errorCount: number;
  attempts: RunAttempt[];
}

export interface DuplicateMatch {
  investigationId: string;
  repository: string;
  issueNumber: number;
  title: string;
  verdict: Verdict;
  similarity: number;
  source: 'pinecone' | 'local-semantic';
}

export interface BoxExportRecord {
  exportedAt: string;
  folder: 'Tovu/Investigations' | 'Tovu/Quarantine';
  fileName: string;
  fileId?: string;
  webUrl?: string;
  mode: 'box-api' | 'local-vault';
}

export interface Investigation {
  id: string;
  issueUrl: string;
  repository: string;
  issueNumber: number;
  issueTitle: string;
  issueAuthor: string;
  issueState: string;
  issueBody: string;
  packageName: string | null;
  reportedVersion: string | null;
  latestVersion: string | null;
  status: InvestigationStatus;
  verdict: Verdict;
  verdictReason: string;
  securityStatus: SecurityStatus;
  securityFlags: SecurityFlag[];
  analysisMode: 'llm' | 'deterministic';
  extractedSummary: string;
  expectedBehavior: string;
  actualBehavior: string;
  generatedTest: string;
  reportedRuns: VersionRunSummary | null;
  latestRuns: VersionRunSummary | null;
  potentialDuplicates: DuplicateMatch[];
  suggestedReply: string;
  cleanupStatus: CleanupStatus;
  cleanupCheckpointId: string | null;
  boxExport: BoxExportRecord | null;
  createdAt: string;
  updatedAt: string;
  durationMs: number | null;
}

export interface InvestigationEvent {
  id: number;
  investigationId: string;
  timestamp: string;
  phase: InvestigationStatus | 'SECURITY' | 'RUNNER' | 'CLEANUP' | 'CONNECTOR';
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
}

export interface RunnerPackageSpec {
  name: string;
  version: string;
  tarballBase64: string;
}

export interface RunnerJobRequest {
  investigationId: string;
  packageName: string;
  testCode: string;
  runsPerVersion: number;
  timeoutMs: number;
  reportedPackage: RunnerPackageSpec;
  latestPackage: RunnerPackageSpec | null;
}

export interface RunnerJobResponse {
  investigationId: string;
  reportedRuns: VersionRunSummary;
  latestRuns: VersionRunSummary | null;
  cleanupConfirmed: boolean;
  cleanupCheckpointId: string;
  runnerIsolation: {
    networkBlocked: boolean;
    envKeysCount: number;
    sandboxUser: string;
    maxOutputBytes: number;
    checkpointRestoredAt: string;
  };
}

export interface SandboxTelemetry {
  coordinatorOnline: boolean;
  runnerOnline: boolean;
  runnerNetworkBlocked: boolean;
  runnerEnvKeysCount: number;
  lastCheckpointId: string | null;
  lastCleanupAt: string | null;
  totalRunsCompleted: number;
  connectors: {
    github: 'connector' | 'token' | 'public-api';
    ai: 'connector' | 'api-key' | 'deterministic-parser';
    box: 'connector' | 'token' | 'local-vault';
    pinecone: 'connector' | 'api-key' | 'local-semantic';
  };
}
