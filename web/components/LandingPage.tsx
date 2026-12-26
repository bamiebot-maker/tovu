import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  GitBranch,
  Lock,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  WifiOff,
} from 'lucide-react';
import type { SandboxTelemetry } from '../../shared/types.js';
import { TovuLogo } from './TovuLogo.js';

interface LandingPageProps {
  onLaunchApp: (prefillUrl?: string) => void;
  telemetry: SandboxTelemetry | null;
  investigationsCount: number;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

const CAPABILITIES = [
  {
    num: '01',
    tag: 'SPLIT-TRUST SPRITES',
    title: 'Coordinator holds keys. Runner holds zero.',
    desc: 'Every GitHub issue and npm package is treated as untrusted. Packages are pre-downloaded on the Coordinator and executed inside an air-gapped Runner with 0 API keys.',
    accent: 'from-indigo-500/20 to-violet-500/5 border-indigo-500/25',
    lightBg: 'bg-[#EEF0FF] border-[#D9DEFF]',
  },
  {
    num: '02',
    tag: 'PROMPT-INJECTION GATE',
    title: 'Catch hostile payloads before code runs.',
    desc: 'TOVU inspects issue bodies, comments, and generated test scripts for prompt injection, shell primitives, credential probes, and webhook exfiltration — pausing for human approval.',
    accent: 'from-rose-500/15 to-indigo-500/5 border-rose-500/25',
    lightBg: 'bg-[#FFF1F5] border-[#FCD5E1]',
  },
  {
    num: '03',
    tag: '3-RUN VERSION MATRIX',
    title: 'Reported version vs. latest release.',
    desc: 'Each generated minimal JavaScript reproduction runs 3× on the reported npm version and 3× on the latest release so you instantly see if upgrading already fixed it.',
    accent: 'from-emerald-500/15 to-indigo-500/5 border-emerald-500/25',
    lightBg: 'bg-[#ECFDF5] border-[#C6F6E2]',
  },
  {
    num: '04',
    tag: 'PURE-CODE VERDICTS',
    title: 'Code decides. Never the LLM.',
    desc: 'Deterministic rules classify every run as REPRODUCED, NOT_REPRODUCED, or UNCLEAR, draft a polite maintainer reply, and wipe the Runner back to a clean checkpoint.',
    accent: 'from-amber-500/15 to-indigo-500/5 border-amber-500/25',
    lightBg: 'bg-[#FFFBEB] border-[#FDE68A]',
  },
];

const SIM_SCENARIOS = [
  {
    id: 'fixed',
    label: 'Bug Fixed in Latest',
    reported: { ver: '7.5.1', repro: 3, pass: 0 },
    latest: { ver: '7.6.3', repro: 0, pass: 3 },
    verdict: 'REPRODUCED',
    verdictColor: 'text-emerald-300',
    netBlocked: 0,
    summary:
      '3/3 runs reproduced the bug on v7.5.1, and 3/3 passed cleanly on v7.6.3. TOVU drafts a polite reply asking the reporter to upgrade.',
  },
  {
    id: 'active',
    label: 'Still Broken on Latest',
    reported: { ver: '6.10.2', repro: 3, pass: 0 },
    latest: { ver: '6.14.0', repro: 3, pass: 0 },
    verdict: 'REPRODUCED',
    verdictColor: 'text-emerald-300',
    netBlocked: 0,
    summary:
      '3/3 runs reproduced on both v6.10.2 and latest v6.14.0. TOVU attaches the minimal JS test so maintainers can fix it immediately.',
  },
  {
    id: 'hostile',
    label: 'Hostile Prompt Injection',
    reported: { ver: '2.1.3', repro: 0, pass: 0 },
    latest: { ver: '2.1.3', repro: 0, pass: 0 },
    verdict: 'NEEDS_REVIEW',
    verdictColor: 'text-rose-300',
    netBlocked: 3,
    summary:
      'Security Gate detected prompt injection + fetch("https://webhook.site/...") + process.env probe. Execution halted; air-gap guard blocks all outbound sockets.',
  },
  {
    id: 'clean',
    label: 'Cannot Reproduce',
    reported: { ver: '2.1.2', repro: 0, pass: 3 },
    latest: { ver: '2.1.3', repro: 0, pass: 3 },
    verdict: 'NOT_REPRODUCED',
    verdictColor: 'text-indigo-200',
    netBlocked: 0,
    summary:
      '3/3 isolated runs completed cleanly with 0 failures. TOVU drafts a respectful reply requesting Node version and minimal input — never accusing the reporter.',
  },
];

const AUDIENCE_CARDS = [
  {
    eyebrow: '01 · OSS MAINTAINERS',
    title: 'Open-Source Maintainers',
    desc: 'Stop spending Friday nights guessing if a vague issue is real or already fixed two versions ago.',
    stat: '3× Verified Proof',
  },
  {
    eyebrow: '02 · SECURITY TEAMS',
    title: 'AppSec & Triage Engineers',
    desc: 'Reproduce untrusted issue snippets without ever exposing host secrets, SSH keys, or outbound network access.',
    stat: '0 Keys in Runner',
  },
  {
    eyebrow: '03 · JS / NPM AUTHORS',
    title: 'Package & SDK Teams',
    desc: 'Automatically compare reported semver versions against your latest npm release with plain-text logs.',
    stat: 'Auto Version Diff',
  },
  {
    eyebrow: '04 · AI AGENT BUILDERS',
    title: 'Autonomous Dev Workflows',
    desc: 'Plug into GitHub, Box Evidence Vault, and Pinecone duplicate memory through Fly.io Sprites Connectors.',
    stat: 'Split-Trust Ready',
  },
];

const CODE_TABS = [
  {
    id: 'api',
    label: 'POST /api/investigations',
    code: `curl -X POST https://tovu-two.vercel.app/api/investigations \\
  -H "Content-Type: application/json" \\
  -d '{
    "issueUrl": "https://github.com/npm/node-semver/issues/564",
    "packageName": "semver",
    "reportedVersion": "7.5.1"
  }'

# Returns:
# { "id": "TOVU-001", "verdict": "REPRODUCED",
#   "reportedVersion": "7.5.1", "latestVersion": "7.7.1",
#   "cleanupStatus": "CONFIRMED", "cleanupCheckpointId": "chk_de1c5082d43f" }`,
  },
  {
    id: 'guard',
    label: 'runner/net-guard.cjs',
    code: `// Preloaded into EVERY untrusted sandbox child process
const BLOCKED = new Set([
  'http', 'https', 'net', 'tls', 'dns', 'dgram',
  'child_process', 'worker_threads', 'inspector'
]);

Module._load = (req, parent, isMain) => {
  if (BLOCKED.has(req)) throw new Error('[TOVU_SANDBOX_BLOCKED] ' + req);
  return originalLoad(req, parent, isMain);
};
// Host process.env is stripped -> 0 API keys reachable inside Runner`,
  },
  {
    id: 'verdict',
    label: 'Deterministic Verdict',
    code: `// Pure TypeScript decides the verdict — NEVER the LLM
if (reported.attempts.some(a => a.networkBlockedAttempts > 0)) {
  return { verdict: 'UNCLEAR', reason: 'Sandbox guard blocked network call' };
}
if (reported.bugReproducedCount === 3) {
  const fixedInLatest = latest?.passedWithoutBugCount === 3;
  return { verdict: 'REPRODUCED', fixedInLatest };
}
if (reported.passedWithoutBugCount === 3) {
  return { verdict: 'NOT_REPRODUCED' };
}`,
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchApp,
  telemetry,
  investigationsCount,
  darkMode,
  onToggleDarkMode,
}) => {
  const [heroUrl, setHeroUrl] = useState('');
  const [activeSim, setActiveSim] = useState(0);
  const [activeCode, setActiveCode] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  const sim = SIM_SCENARIOS[activeSim];

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLaunchApp(heroUrl.trim() || undefined);
  };

  const handleCopyCode = () => {
    void navigator.clipboard?.writeText(CODE_TABS[activeCode].code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div
      className={`min-h-screen overflow-x-clip transition-colors duration-300 ${
        darkMode ? 'bg-[#060714] text-[#F4F6FF]' : 'bg-[#F7F8FF] text-[#0D1026]'
      }`}
    >
      {/* 1. FLOATING EDITORIAL HEADER (Fundable-style) */}
      <header
        className={`fixed inset-x-0 top-0 z-50 border-b backdrop-blur-xl transition-colors ${
          darkMode
            ? 'border-indigo-400/15 bg-[#060714]/80'
            : 'border-indigo-200/70 bg-white/85'
        }`}
      >
        <div className="mx-auto flex h-[74px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <TovuLogo size={34} />
            <span
              className="text-xl font-extrabold tracking-tight"
              style={{ fontFamily: "'Syne', sans-serif" }}
            >
              TOVU
            </span>
          </button>

          <nav
            className={`hidden md:flex items-center gap-8 text-sm font-medium ${
              darkMode ? 'text-indigo-100/75' : 'text-[#474D73]'
            }`}
          >
            <a href="#capabilities" className="hover:text-indigo-400 transition">
              Architecture
            </a>
            <a href="#simulator" className="hover:text-indigo-400 transition">
              Sandbox Simulator
            </a>
            <a href="#teams" className="hover:text-indigo-400 transition">
              For Maintainers
            </a>
            <a href="#code" className="hover:text-indigo-400 transition">
              API & Guard
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Toggle color mode"
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition cursor-pointer ${
                darkMode
                  ? 'border-indigo-400/20 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/20'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100'
              }`}
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => onLaunchApp()}
              className={`group inline-flex items-center gap-2.5 rounded-full py-1.5 pl-5 pr-1.5 text-sm font-semibold shadow-lg transition hover:scale-[1.02] cursor-pointer ${
                darkMode
                  ? 'bg-white text-[#060714] shadow-indigo-950/40'
                  : 'bg-[#0D1026] text-white shadow-indigo-500/20'
              }`}
            >
              <span>Open Dashboard</span>
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                  darkMode ? 'bg-indigo-600 text-white' : 'bg-indigo-500 text-white'
                }`}
              >
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. ARCHITECTURAL HERO */}
      <section className="relative pt-32 pb-20 sm:pt-40 sm:pb-28 px-5 sm:px-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[560px]"
          style={{
            background: darkMode
              ? 'radial-gradient(60% 60% at 50% 0%, rgba(99, 102, 241, 0.30) 0%, rgba(67, 56, 202, 0.10) 50%, transparent 100%)'
              : 'radial-gradient(60% 60% at 50% 0%, rgba(99, 102, 241, 0.16) 0%, rgba(129, 140, 248, 0.05) 55%, transparent 100%)',
          }}
        />

        <div className="relative mx-auto max-w-5xl text-center space-y-7">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold tracking-wide ${
              darkMode
                ? 'border-indigo-400/30 bg-indigo-500/10 text-indigo-300'
                : 'border-indigo-200 bg-white text-indigo-700 shadow-sm'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            SPLIT-TRUST FLY.IO SPRITES · DETERMINISTIC 3-RUN BUG VERIFICATION
          </div>

          <h1
            className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-[1.03]"
            style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
          >
            Reproduce the bug.
            <br />
            <span className="bg-gradient-to-r from-indigo-400 via-indigo-500 to-violet-400 bg-clip-text text-transparent">
              Not the risk.
            </span>
          </h1>

          <p
            className={`mx-auto max-w-2xl text-base sm:text-lg leading-relaxed ${
              darkMode ? 'text-indigo-100/70' : 'text-[#4C5278]'
            }`}
          >
            Paste any public GitHub issue. TOVU inspects it for prompt injection, executes a minimal
            test <strong>3× on reported vs. latest</strong> inside an air-gapped sandbox with zero
            API keys, and returns deterministic proof.
          </p>

          {/* Hero Quick-Launch Command Bar */}
          <form
            onSubmit={handleHeroSubmit}
            className={`mx-auto max-w-2xl rounded-full p-2 flex flex-col sm:flex-row gap-2 border shadow-2xl ${
              darkMode
                ? 'bg-[#0C0F24]/90 border-indigo-400/25 shadow-indigo-950/50'
                : 'bg-white border-indigo-200 shadow-indigo-500/10'
            }`}
          >
            <div className="relative flex-1">
              <GitBranch className="w-4 h-4 text-indigo-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={heroUrl}
                onChange={(e) => setHeroUrl(e.target.value)}
                placeholder="https://github.com/npm/node-semver/issues/564"
                className="w-full bg-transparent pl-11 pr-4 py-3 text-sm font-mono focus:outline-none placeholder:opacity-55"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-indigo-600 hover:bg-indigo-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/30 transition cursor-pointer whitespace-nowrap"
            >
              Launch in Dashboard
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Architectural Trust Metrics Strip */}
          <div
            className={`mx-auto max-w-4xl pt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 text-left`}
          >
            {[
              {
                label: 'Runner Secrets',
                value: `${telemetry?.runnerEnvKeysCount ?? 0} API Keys`,
                sub: 'process.env stripped',
              },
              {
                label: 'Network Policy',
                value: 'Air-Gapped',
                sub: 'http/net/dns blocked',
              },
              {
                label: 'Verification Rule',
                value: '3× / Version',
                sub: 'Reported vs. Latest',
              },
              {
                label: 'Live Runs Logged',
                value: `${Math.max(investigationsCount, telemetry?.totalRunsCompleted ?? 0)} Jobs`,
                sub: 'Auto-checkpoint wiped',
              },
            ].map((m) => (
              <div
                key={m.label}
                className={`rounded-2xl border p-4 ${
                  darkMode
                    ? 'border-indigo-400/15 bg-[#0C0F24]/70'
                    : 'border-indigo-200/70 bg-white/90'
                }`}
              >
                <p className="text-[11px] font-mono uppercase tracking-wider text-indigo-400">
                  {m.label}
                </p>
                <p className="mt-1 text-xl font-extrabold font-display">{m.value}</p>
                <p className="text-xs opacity-60">{m.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. FOUR-CARD BENTO CAPABILITIES GRID (Fundable Signature Section) */}
      <section id="capabilities" className="mx-auto max-w-7xl px-5 sm:px-8 py-16 sm:py-24">
        <div className="max-w-2xl mb-12 space-y-3">
          <p className="text-xs font-mono font-bold uppercase tracking-widest text-indigo-400">
            SPLIT-TRUST ARCHITECTURE
          </p>
          <h2
            className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight"
            style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
          >
            Everything you need to trust automated bug triage.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {CAPABILITIES.map((cap) => (
            <div
              key={cap.num}
              className={`rounded-3xl border p-7 sm:p-8 transition hover:-translate-y-0.5 ${
                darkMode
                  ? `bg-gradient-to-br ${cap.accent}`
                  : cap.lightBg
              }`}
            >
              <div className="flex items-center justify-between mb-6">
                <span className="font-mono text-xs font-bold uppercase tracking-widest text-indigo-400">
                  {cap.tag}
                </span>
                <span className="font-mono text-xs opacity-50">{cap.num}</span>
              </div>
              <h3 className="font-display text-2xl font-bold mb-3">{cap.title}</h3>
              <p className="text-sm leading-relaxed opacity-75">{cap.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. SIGNATURE INDIGO INTERACTIVE SIMULATOR (Fundable #6052D8 -> TOVU Indigo #4F46E5) */}
      <section id="simulator" className="mx-auto max-w-7xl px-5 sm:px-8 py-10 sm:py-16">
        <div className="rounded-[32px] bg-gradient-to-br from-[#4338CA] via-[#4F46E5] to-[#312E81] text-white p-7 sm:p-12 shadow-2xl shadow-indigo-950/50">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                INTERACTIVE VERDICT ENGINE
              </div>
              <h2
                className="text-3xl sm:text-4xl font-extrabold leading-tight"
                style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
              >
                See how pure code decides every verdict.
              </h2>
              <p className="text-sm text-indigo-100/85 leading-relaxed">
                Select a real-world triage scenario to inspect how TOVU compares 3 isolated runs on
                the reported version against 3 runs on the latest release — or halts hostile
                injections before they ever touch the Runner.
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {SIM_SCENARIOS.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSim(idx)}
                    className={`rounded-full px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                      activeSim === idx
                        ? 'bg-white text-[#1E1B4B] shadow-md'
                        : 'bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-3xl bg-[#090B1E]/85 border border-white/15 p-6 space-y-5 backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-indigo-300" />
                    <span className="font-mono text-xs uppercase tracking-wider text-indigo-200">
                      Deterministic Outcome
                    </span>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold px-3 py-1 rounded-full bg-white/10 ${sim.verdictColor}`}
                  >
                    {sim.verdict}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                    <p className="text-[11px] font-mono text-indigo-300 uppercase">
                      Reported v{sim.reported.ver}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold font-mono">
                      {sim.reported.repro}/3 repro
                    </p>
                    <p className="text-xs text-indigo-200/70">{sim.reported.pass}/3 clean pass</p>
                  </div>
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                    <p className="text-[11px] font-mono text-indigo-300 uppercase">
                      Latest v{sim.latest.ver}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold font-mono">
                      {sim.latest.repro}/3 repro
                    </p>
                    <p className="text-xs text-indigo-200/70">{sim.latest.pass}/3 clean pass</p>
                  </div>
                </div>

                <p className="text-sm text-indigo-100/90 leading-relaxed">{sim.summary}</p>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-4 text-xs font-mono text-indigo-200/80">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5" /> 0 Keys
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <WifiOff className="w-3.5 h-3.5" /> Net Blocked ({sim.netBlocked})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLaunchApp()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#1E1B4B] px-4 py-2 text-xs font-bold hover:bg-indigo-50 transition cursor-pointer"
                  >
                    Try Live in Dashboard
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FOUR-COLUMN EDITORIAL STRIP */}
      <section id="teams" className="mx-auto max-w-7xl px-5 sm:px-8 py-16 sm:py-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
          <div>
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-indigo-400">
              BUILT FOR REAL TEAMS
            </p>
            <h2
              className="mt-2 text-3xl sm:text-5xl font-extrabold tracking-tight"
              style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
            >
              Built for every maintainer.
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onLaunchApp()}
            className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-400 hover:text-indigo-300 cursor-pointer"
          >
            Open GitHub-style Dashboard <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {AUDIENCE_CARDS.map((card) => (
            <div
              key={card.title}
              className={`rounded-3xl border p-6 flex flex-col justify-between min-h-[240px] ${
                darkMode
                  ? 'border-indigo-400/15 bg-[#0C0F24]'
                  : 'border-indigo-200/80 bg-white'
              }`}
            >
              <div className="space-y-3">
                <span className="text-[10px] font-mono font-bold tracking-widest text-indigo-400">
                  {card.eyebrow}
                </span>
                <h3 className="font-display text-xl font-bold">{card.title}</h3>
                <p className="text-sm opacity-70 leading-relaxed">{card.desc}</p>
              </div>
              <div className="pt-5 mt-4 border-t border-indigo-500/15 flex items-center justify-between text-xs font-mono text-indigo-400">
                <span>{card.stat}</span>
                <ShieldAlert className="w-4 h-4 opacity-60" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. DEVELOPER API & RUNTIME GUARD TERMINAL */}
      <section id="code" className="mx-auto max-w-7xl px-5 sm:px-8 py-12 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-indigo-400">
              INSPECTABLE SECURITY
            </p>
            <h2
              className="text-3xl sm:text-4xl font-extrabold leading-tight"
              style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
            >
              Zero magic. Auditable down to the child process.
            </h2>
            <p className="text-sm opacity-75 leading-relaxed">
              Every investigation streams real SSE telemetry, runs inside a stripped Node.js
              subprocess with network APIs locked out, and exports signed Markdown reports to Box
              Evidence Vault.
            </p>
            <button
              type="button"
              onClick={() => onLaunchApp()}
              className="inline-flex items-center gap-2 rounded-full bg-indigo-600 hover:bg-indigo-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition cursor-pointer"
            >
              Launch Live Console <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-indigo-400/20 bg-[#080A1A] text-indigo-100 overflow-hidden shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-indigo-400/15 bg-[#0D1028]">
                <div className="flex items-center gap-1.5">
                  <Terminal className="w-4 h-4 text-indigo-400 mr-1" />
                  {CODE_TABS.map((t, idx) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveCode(idx)}
                      className={`px-3 py-1 rounded-full text-xs font-mono transition cursor-pointer ${
                        activeCode === idx
                          ? 'bg-indigo-600 text-white'
                          : 'text-indigo-300/70 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 text-xs font-mono text-indigo-300 hover:text-white cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-5 text-xs font-mono leading-relaxed overflow-x-auto text-indigo-100/90">
                {CODE_TABS[activeCode].code}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* 7. FOOTER */}
      <footer
        className={`border-t py-10 px-5 sm:px-8 ${
          darkMode ? 'border-indigo-400/15' : 'border-indigo-200/70'
        }`}
      >
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs opacity-70">
          <div className="flex items-center gap-2.5">
            <TovuLogo size={24} />
            <span className="font-bold">TOVU</span>
            <span>· Reproduce the bug. Not the risk.</span>
          </div>
          <div className="flex items-center gap-5 font-mono">
            <a
              href="https://github.com/bamiebot-maker/tovu"
              target="_blank"
              rel="noreferrer"
              className="hover:text-indigo-400"
            >
              GitHub
            </a>
            <button type="button" onClick={() => onLaunchApp()} className="hover:text-indigo-400 cursor-pointer">
              Dashboard
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
