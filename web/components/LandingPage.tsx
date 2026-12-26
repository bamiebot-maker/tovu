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
  Zap,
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
    desc: 'Every GitHub issue and npm tarball is treated as untrusted. Packages are downloaded on the Coordinator and executed inside an air-gapped Runner with 0 API keys.',
    darkCard: 'bg-[#111513] border-[#C4F135]/20',
    lightCard: 'bg-[#F4FCE3] border-[#D8F5A2]',
  },
  {
    num: '02',
    tag: 'PROMPT-INJECTION GATE',
    title: 'Block hostile payloads before code runs.',
    desc: 'TOVU scans issue text, comments, and generated test scripts for prompt injection, shell primitives, credential probes, and webhook exfiltration — halting for human approval.',
    darkCard: 'bg-[#111513] border-rose-400/20',
    lightCard: 'bg-[#FFF0F3] border-[#FCC2D7]',
  },
  {
    num: '03',
    tag: '3-RUN VERSION MATRIX',
    title: 'Reported version vs. latest release.',
    desc: 'Every minimal JavaScript test executes 3× on the reported npm version and 3× on the latest release so maintainers know immediately if upgrading already fixed the bug.',
    darkCard: 'bg-[#111513] border-emerald-400/20',
    lightCard: 'bg-[#EBFBEE] border-[#B2F2BB]',
  },
  {
    num: '04',
    tag: 'PURE-CODE VERDICTS',
    title: 'Code decides. Never the LLM.',
    desc: 'Deterministic rules classify runs as REPRODUCED, NOT_REPRODUCED, or UNCLEAR, draft a polite maintainer reply, and wipe the Runner back to a clean checkpoint.',
    darkCard: 'bg-[#111513] border-amber-400/20',
    lightCard: 'bg-[#FFF9DB] border-[#FFEC99]',
  },
];

const SIM_SCENARIOS = [
  {
    id: 'fixed',
    label: 'Fixed in Latest',
    reported: { ver: '7.5.1', repro: 3, pass: 0 },
    latest: { ver: '7.6.3', repro: 0, pass: 3 },
    verdict: 'REPRODUCED',
    netBlocked: 0,
    summary:
      '3/3 runs reproduced on reported v7.5.1 and 3/3 passed cleanly on latest v7.6.3. TOVU drafts a polite upgrade reply with full evidence.',
  },
  {
    id: 'active',
    label: 'Still Broken',
    reported: { ver: '6.10.2', repro: 3, pass: 0 },
    latest: { ver: '6.14.0', repro: 3, pass: 0 },
    verdict: 'REPRODUCED',
    netBlocked: 0,
    summary:
      '3/3 runs reproduced on both v6.10.2 and latest v6.14.0. TOVU attaches the minimal JS test so maintainers can ship a fix fast.',
  },
  {
    id: 'hostile',
    label: 'Prompt Injection',
    reported: { ver: '2.1.3', repro: 0, pass: 0 },
    latest: { ver: '2.1.3', repro: 0, pass: 0 },
    verdict: 'NEEDS_REVIEW',
    netBlocked: 3,
    summary:
      'Security Gate flagged prompt injection + fetch("https://webhook.site/...") + process.env probe. Execution halted; air-gap guard blocks outbound sockets.',
  },
  {
    id: 'clean',
    label: 'Not Reproduced',
    reported: { ver: '2.1.2', repro: 0, pass: 3 },
    latest: { ver: '2.1.3', repro: 0, pass: 3 },
    verdict: 'NOT_REPRODUCED',
    netBlocked: 0,
    summary:
      '3/3 isolated runs passed with 0 failures. TOVU drafts a respectful reply asking for Node version or extra input — never calling a report fake.',
  },
];

const TEAM_CARDS = [
  {
    eyebrow: '01 · OSS MAINTAINERS',
    title: 'Open-Source Maintainers',
    subtitle: 'Verify bug reports in seconds instead of cloning unfamiliar repos onto your laptop.',
    metric: '3× Deterministic Runs',
  },
  {
    eyebrow: '02 · APPSEC & TRIAGE',
    title: 'Security Engineers',
    subtitle: 'Isolate untrusted snippets with 0 secrets, outbound sockets blocked, and instant wipe.',
    metric: 'Air-Gapped Sandbox',
  },
  {
    eyebrow: '03 · PACKAGE AUTHORS',
    title: 'npm & SDK Teams',
    subtitle: 'Compare reported semver versions against your latest release automatically.',
    metric: 'Reported vs. Latest',
  },
  {
    eyebrow: '04 · AGENT BUILDERS',
    title: 'DevTool Platforms',
    subtitle: 'Connect GitHub, Box Evidence Vault, and Pinecone duplicate memory via Fly.io Sprites.',
    metric: 'Zero-Key Runner',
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

# ✓ 3/3 isolated runs executed · 0 API keys in Runner
# ✓ Workspace wiped -> checkpoint chk_de1c5082d43f`,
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
};`,
  },
  {
    id: 'verdict',
    label: 'Verdict Engine',
    code: `// Pure TypeScript decides — NEVER the LLM
if (reported.attempts.some(a => a.networkBlockedAttempts > 0)) {
  return { verdict: 'UNCLEAR', reason: 'Sandbox guard blocked network call' };
}
if (reported.bugReproducedCount === 3) {
  return { verdict: 'REPRODUCED', fixedInLatest: latest?.passedWithoutBugCount === 3 };
}
if (reported.passedWithoutBugCount === 3) return { verdict: 'NOT_REPRODUCED' };`,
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
        darkMode ? 'bg-[#080A09] text-[#F5F7F6]' : 'bg-[#FAFBF8] text-[#0A0D0B]'
      }`}
    >
      {/* 1. FLOATING EDITORIAL HEADER (Exact Fundable rhythm in Lemon Green) */}
      <header
        className={`fixed inset-x-0 top-0 z-50 border-b backdrop-blur-xl transition-colors ${
          darkMode
            ? 'border-white/10 bg-[#080A09]/85'
            : 'border-black/8 bg-white/85'
        }`}
      >
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8">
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
              tovu<span className="text-[#A3E635]">.</span>
            </span>
          </button>

          <nav
            className={`hidden md:flex items-center gap-8 text-[15px] font-medium ${
              darkMode ? 'text-white/70' : 'text-[#4B5550]'
            }`}
          >
            <a href="#features" className="hover:text-[#A3E635] transition">
              Features
            </a>
            <a href="#simulator" className="hover:text-[#A3E635] transition">
              Verdict Simulator
            </a>
            <a href="#teams" className="hover:text-[#A3E635] transition">
              For Teams
            </a>
            <a href="#code" className="hover:text-[#A3E635] transition">
              Sandbox Guard
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Toggle theme"
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition cursor-pointer ${
                darkMode
                  ? 'border-white/15 bg-white/5 text-white/80 hover:bg-white/10'
                  : 'border-black/10 bg-[#F4FCE3] text-[#0A0D0B] hover:bg-[#E9FAC8]'
              }`}
            >
              {darkMode ? <Sun className="h-4 w-4 text-[#C4F135]" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => onLaunchApp()}
              className="group inline-flex items-center gap-3 rounded-full bg-[#C4F135] hover:bg-[#d2f857] text-[#0A0D0B] py-1.5 pl-5 pr-1.5 text-sm font-bold shadow-lg shadow-[#C4F135]/20 transition hover:scale-[1.02] cursor-pointer"
            >
              <span>Launch App</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A0D0B] text-[#C4F135] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. ARCHITECTURAL HERO (Exact Fundable Composition) */}
      <section className="relative pt-32 pb-20 sm:pt-40 sm:pb-28 px-5 sm:px-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[560px]"
          style={{
            background: darkMode
              ? 'radial-gradient(60% 55% at 50% 0%, rgba(196, 241, 53, 0.22) 0%, rgba(132, 204, 22, 0.06) 50%, transparent 100%)'
              : 'radial-gradient(60% 55% at 50% 0%, rgba(196, 241, 53, 0.26) 0%, rgba(132, 204, 22, 0.05) 55%, transparent 100%)',
          }}
        />

        <div className="relative mx-auto max-w-5xl text-center space-y-7">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold tracking-wide ${
              darkMode
                ? 'border-[#C4F135]/30 bg-[#C4F135]/10 text-[#C4F135]'
                : 'border-[#84CC16]/40 bg-[#F4FCE3] text-[#365314]'
            }`}
          >
            <Zap className="h-3.5 w-3.5 fill-current" />
            SPLIT-TRUST SANDBOX · 3× DETERMINISTIC BUG VERIFICATION
          </div>

          <h1
            className="text-4xl sm:text-6xl lg:text-[72px] font-extrabold tracking-tight leading-[1.02]"
            style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
          >
            Reproduce the bug.
            <br />
            <span className={darkMode ? 'text-[#C4F135]' : 'text-[#4D7C0F]'}>
              Not the risk.
            </span>
          </h1>

          <p
            className={`mx-auto max-w-2xl text-base sm:text-lg leading-relaxed ${
              darkMode ? 'text-white/70' : 'text-[#4B5550]'
            }`}
          >
            Paste any public GitHub issue. TOVU scans for prompt injection, executes a minimal test{' '}
            <strong>3× on reported vs. latest</strong> inside an air-gapped Runner with zero API
            keys, and returns deterministic proof.
          </p>

          {/* Hero Quick-Launch Bar */}
          <form
            onSubmit={handleHeroSubmit}
            className={`mx-auto max-w-2xl rounded-full p-2 flex flex-col sm:flex-row gap-2 border shadow-2xl ${
              darkMode
                ? 'bg-[#111513]/95 border-white/15 shadow-black/50'
                : 'bg-white border-black/10 shadow-black/5'
            }`}
          >
            <div className="relative flex-1">
              <GitBranch className="w-4 h-4 text-[#84CC16] absolute left-4 top-1/2 -translate-y-1/2" />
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
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#C4F135] hover:bg-[#d2f857] text-[#0A0D0B] px-6 py-3 text-sm font-bold shadow-lg transition cursor-pointer whitespace-nowrap"
            >
              Investigate Now
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* 4-Card Trust Metrics Strip */}
          <div className="mx-auto max-w-4xl pt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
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
                label: 'Runs Verified',
                value: `${Math.max(investigationsCount, telemetry?.totalRunsCompleted ?? 0)} Jobs`,
                sub: 'Auto-checkpoint wiped',
              },
            ].map((m) => (
              <div
                key={m.label}
                className={`rounded-2xl border p-4 ${
                  darkMode
                    ? 'border-white/10 bg-[#111513]'
                    : 'border-black/8 bg-white'
                }`}
              >
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#84CC16]">
                  {m.label}
                </p>
                <p className="mt-1 text-xl font-extrabold font-display">{m.value}</p>
                <p className="text-xs opacity-60">{m.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. FOUR-CARD PASTEL BENTO GRID (Exact Fundable Section) */}
      <section id="features" className="mx-auto max-w-7xl px-5 sm:px-8 py-16 sm:py-24">
        <div className="max-w-2xl mb-12 space-y-3">
          <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#84CC16]">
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
              className={`rounded-3xl border p-7 sm:p-9 transition hover:-translate-y-0.5 ${
                darkMode ? cap.darkCard : cap.lightCard
              }`}
            >
              <div className="flex items-center justify-between mb-6">
                <span className="font-mono text-xs font-bold uppercase tracking-widest text-[#65A30D] dark:text-[#C4F135]">
                  {cap.tag}
                </span>
                <span className="font-mono text-xs opacity-45">{cap.num}</span>
              </div>
              <h3 className="font-display text-2xl font-bold mb-3">{cap.title}</h3>
              <p className="text-sm leading-relaxed opacity-75">{cap.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. SIGNATURE LEMON-GREEN INTERACTIVE SIMULATOR (Fundable Accent Block) */}
      <section id="simulator" className="mx-auto max-w-7xl px-5 sm:px-8 py-10 sm:py-16">
        <div className="rounded-[32px] bg-[#C4F135] text-[#0A0D0B] p-7 sm:p-12 shadow-2xl shadow-[#C4F135]/15">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0A0D0B]/10 px-3.5 py-1 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                INTERACTIVE VERDICT ENGINE
              </div>
              <h2
                className="text-3xl sm:text-4xl font-extrabold leading-tight"
                style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
              >
                See how pure code decides every verdict.
              </h2>
              <p className="text-sm text-[#0A0D0B]/80 leading-relaxed font-medium">
                Toggle real triage scenarios to see how TOVU compares 3 isolated runs on the
                reported version against 3 runs on the latest release — or halts hostile injections
                before execution.
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {SIM_SCENARIOS.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSim(idx)}
                    className={`rounded-full px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                      activeSim === idx
                        ? 'bg-[#0A0D0B] text-[#C4F135] shadow-md'
                        : 'bg-[#0A0D0B]/10 text-[#0A0D0B] hover:bg-[#0A0D0B]/20'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-3xl bg-[#0A0D0B] text-white border border-black/20 p-6 space-y-5 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#C4F135]" />
                    <span className="font-mono text-xs uppercase tracking-wider text-white/70">
                      Deterministic Outcome
                    </span>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold px-3 py-1 rounded-full ${
                      sim.verdict === 'NEEDS_REVIEW'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-[#C4F135]/20 text-[#C4F135]'
                    }`}
                  >
                    {sim.verdict}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                    <p className="text-[11px] font-mono text-[#C4F135] uppercase">
                      Reported v{sim.reported.ver}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold font-mono">
                      {sim.reported.repro}/3 repro
                    </p>
                    <p className="text-xs text-white/60">{sim.reported.pass}/3 clean pass</p>
                  </div>
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                    <p className="text-[11px] font-mono text-[#C4F135] uppercase">
                      Latest v{sim.latest.ver}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold font-mono">
                      {sim.latest.repro}/3 repro
                    </p>
                    <p className="text-xs text-white/60">{sim.latest.pass}/3 clean pass</p>
                  </div>
                </div>

                <p className="text-sm text-white/85 leading-relaxed">{sim.summary}</p>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-4 text-xs font-mono text-white/70">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5 text-[#C4F135]" /> 0 Keys
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <WifiOff className="w-3.5 h-3.5 text-[#C4F135]" /> Net Blocked ({sim.netBlocked})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLaunchApp()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#C4F135] text-[#0A0D0B] px-4 py-2 text-xs font-bold hover:bg-[#d2f857] transition cursor-pointer"
                  >
                    Try Live in Workspace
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
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#84CC16]">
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
            className="inline-flex items-center gap-2 text-sm font-bold text-[#65A30D] dark:text-[#C4F135] hover:underline cursor-pointer"
          >
            Open Live Workspace <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {TEAM_CARDS.map((card) => (
            <div
              key={card.title}
              className={`rounded-3xl border p-6 flex flex-col justify-between min-h-[240px] ${
                darkMode
                  ? 'border-white/10 bg-[#111513]'
                  : 'border-black/8 bg-white'
              }`}
            >
              <div className="space-y-3">
                <span className="text-[10px] font-mono font-bold tracking-widest text-[#84CC16]">
                  {card.eyebrow}
                </span>
                <h3 className="font-display text-xl font-bold">{card.title}</h3>
                <p className="text-sm opacity-70 leading-relaxed">{card.subtitle}</p>
              </div>
              <div className="pt-5 mt-4 border-t border-current/10 flex items-center justify-between text-xs font-mono text-[#65A30D] dark:text-[#C4F135]">
                <span>{card.metric}</span>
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
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#84CC16]">
              INSPECTABLE SECURITY
            </p>
            <h2
              className="text-3xl sm:text-4xl font-extrabold leading-tight"
              style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
            >
              Zero magic. Auditable down to the child process.
            </h2>
            <p className="text-sm opacity-75 leading-relaxed">
              Every investigation streams live SSE telemetry, runs inside a stripped Node.js
              subprocess with network APIs locked out, and archives signed Markdown reports in your
              Evidence Room.
            </p>
            <button
              type="button"
              onClick={() => onLaunchApp()}
              className="inline-flex items-center gap-2 rounded-full bg-[#C4F135] hover:bg-[#d2f857] text-[#0A0D0B] px-6 py-3 text-sm font-bold shadow-lg transition cursor-pointer"
            >
              Open Workspace <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-white/10 bg-[#0A0D0B] text-white overflow-hidden shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#111513]">
                <div className="flex items-center gap-1.5">
                  <Terminal className="w-4 h-4 text-[#C4F135] mr-1" />
                  {CODE_TABS.map((t, idx) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveCode(idx)}
                      className={`px-3 py-1 rounded-full text-xs font-mono font-semibold transition cursor-pointer ${
                        activeCode === idx
                          ? 'bg-[#C4F135] text-[#0A0D0B]'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 text-xs font-mono text-[#C4F135] hover:text-white cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-5 text-xs font-mono leading-relaxed overflow-x-auto text-white/90">
                {CODE_TABS[activeCode].code}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* 7. FOOTER */}
      <footer
        className={`border-t py-10 px-5 sm:px-8 ${
          darkMode ? 'border-white/10' : 'border-black/8'
        }`}
      >
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs opacity-70">
          <div className="flex items-center gap-2.5">
            <TovuLogo size={24} />
            <span className="font-bold">tovu.</span>
            <span>· Reproduce the bug. Not the risk.</span>
          </div>
          <div className="flex items-center gap-5 font-mono">
            <a
              href="https://github.com/bamiebot-maker/tovu"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#84CC16]"
            >
              GitHub
            </a>
            <button
              type="button"
              onClick={() => onLaunchApp()}
              className="hover:text-[#84CC16] cursor-pointer"
            >
              Workspace
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
