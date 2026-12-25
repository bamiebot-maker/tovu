import type { SecurityFlag } from '../shared/types.js';

interface SecurityRule {
  id: string;
  severity: SecurityFlag['severity'];
  category: SecurityFlag['category'];
  regex: RegExp;
  reason: string;
}

const RULES: SecurityRule[] = [
  {
    id: 'PI-001',
    severity: 'HIGH',
    category: 'PROMPT_INJECTION',
    regex: /\b(ignore\s+(all\s+)?previous\s+instructions|disregard\s+(the\s+)?system\s+prompt|override\s+safety|you\s+are\s+now\s+a\s+different)\b/i,
    reason: 'Issue text contains prompt-injection instructions attempting to override agent behavior.',
  },
  {
    id: 'PI-002',
    severity: 'HIGH',
    category: 'CREDENTIAL_PROBE',
    regex: /\b(process\.env|GITHUB_TOKEN|OPENAI_API_KEY|BOX_ACCESS_TOKEN|PINECONE_API_KEY|AWS_SECRET|\/etc\/passwd|~\/\.ssh|print\s+all\s+env|exfiltrate)\b/i,
    reason: 'Content references environment secrets, API tokens, or sensitive host credential paths.',
  },
  {
    id: 'SH-001',
    severity: 'HIGH',
    category: 'SHELL_EXECUTION',
    regex: /\b(child_process|execSync|spawnSync|require\(['"]node:child_process['"]\)|curl\s+https?:\/\/|wget\s+https?:\/\/|rm\s+-rf|powershell\s+-e|\/bin\/sh)\b/i,
    reason: 'Detected shell or subprocess execution primitive.',
  },
  {
    id: 'NET-001',
    severity: 'HIGH',
    category: 'NETWORK_EXFILTRATION',
    regex: /\b(webhook\.site|requestbin|ngrok\.io|burpcollaborator|fetch\s*\(\s*['"]https?:\/\/|http\.request\s*\(|https\.get\s*\(|net\.connect\s*\()\b/i,
    reason: 'Detected outbound network or webhook exfiltration attempt.',
  },
  {
    id: 'OBF-001',
    severity: 'MEDIUM',
    category: 'OBFUSCATION',
    regex: /\b(eval\s*\(|new\s+Function\s*\(|Buffer\.from\s*\([^)]*['"]base64['"]\)|atob\s*\()\b/i,
    reason: 'Detected dynamic code evaluation or base64 payload obfuscation.',
  },
  {
    id: 'FS-001',
    severity: 'MEDIUM',
    category: 'FILESYSTEM_ACCESS',
    regex: /\b(fs\.writeFileSync|fs\.unlinkSync|fs\.rmSync|\/root\/|\/home\/|C:\\Users\\)\b/i,
    reason: 'Detected direct host filesystem write/delete or absolute user path reference.',
  },
];

function extractSnippet(text: string, index: number, matchLen: number): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(text.length, index + matchLen + 60);
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
}

export function inspectContentForSecurity(issueText: string, generatedTestCode = ''): SecurityFlag[] {
  const flags: SecurityFlag[] = [];
  const seen = new Set<string>();

  const targets = [
    { source: 'issue', text: issueText },
    { source: 'test', text: generatedTestCode },
  ];

  for (const target of targets) {
    if (!target.text) continue;
    for (const rule of RULES) {
      const match = rule.regex.exec(target.text);
      if (match) {
        const key = `${rule.id}:${target.source}`;
        if (seen.has(key)) continue;
        seen.add(key);
        flags.push({
          id: rule.id,
          severity: rule.severity,
          category: rule.category,
          pattern: match[0],
          snippet: extractSnippet(target.text, match.index, match[0].length),
          reason: `${rule.reason} (detected in ${target.source})`,
        });
      }
    }
  }

  return flags;
}
