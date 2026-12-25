export interface ParsedGitHubIssueUrl {
  owner: string;
  repo: string;
  repository: string;
  issueNumber: number;
  canonicalUrl: string;
}

export interface GitHubIssueData {
  owner: string;
  repo: string;
  repository: string;
  issueNumber: number;
  title: string;
  body: string;
  author: string;
  state: string;
  comments: string[];
  repoPackageName: string | null;
}

export function parseGitHubIssueUrl(rawUrl: string): ParsedGitHubIssueUrl {
  const trimmed = rawUrl.trim();
  const match = trimmed.match(
    /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/issues\/(\d+)(?:[/?#].*)?$/i
  );
  if (!match) {
    throw new Error(
      'Invalid GitHub issue URL. Expected format: https://github.com/<owner>/<repo>/issues/<number>'
    );
  }
  const [, owner, repo, numStr] = match;
  const issueNumber = Number.parseInt(numStr, 10);
  return {
    owner,
    repo,
    repository: `${owner}/${repo}`,
    issueNumber,
    canonicalUrl: `https://github.com/${owner}/${repo}/issues/${issueNumber}`,
  };
}

function getGitHubBaseAndHeaders(): { baseUrl: string; headers: Record<string, string> } {
  const connectorUrl = process.env.GITHUB_CONNECTOR_URL?.trim();
  const token = process.env.GITHUB_TOKEN?.trim();

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'TOVU-Secure-Bug-Reproduction-Agent/1.0',
  };

  if (connectorUrl) {
    // Fly.io Sprites Connector holds the token outside the app
    return { baseUrl: connectorUrl.replace(/\/$/, ''), headers };
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return { baseUrl: 'https://api.github.com', headers };
}

export function getGitHubConnectorMode(): 'connector' | 'token' | 'public-api' {
  if (process.env.GITHUB_CONNECTOR_URL?.trim()) return 'connector';
  if (process.env.GITHUB_TOKEN?.trim()) return 'token';
  return 'public-api';
}

export async function fetchGitHubIssue(parsed: ParsedGitHubIssueUrl): Promise<GitHubIssueData> {
  const { baseUrl, headers } = getGitHubBaseAndHeaders();

  const issueRes = await fetch(
    `${baseUrl}/repos/${parsed.owner}/${parsed.repo}/issues/${parsed.issueNumber}`,
    { headers, signal: AbortSignal.timeout(12000) }
  );

  if (issueRes.status === 404) {
    throw new Error(`GitHub issue ${parsed.repository}#${parsed.issueNumber} was not found or is private.`);
  }
  if (issueRes.status === 403) {
    throw new Error(
      'GitHub API rate limit reached. Configure GITHUB_TOKEN or Fly.io GITHUB_CONNECTOR_URL.'
    );
  }
  if (!issueRes.ok) {
    throw new Error(`GitHub API error (${issueRes.status}): ${await issueRes.text()}`);
  }

  const issueJson = (await issueRes.json()) as {
    title?: string;
    body?: string | null;
    state?: string;
    user?: { login?: string };
  };

  // Fetch up to 5 comments for additional reproduction context
  let comments: string[] = [];
  try {
    const commentsRes = await fetch(
      `${baseUrl}/repos/${parsed.owner}/${parsed.repo}/issues/${parsed.issueNumber}/comments?per_page=5`,
      { headers, signal: AbortSignal.timeout(8000) }
    );
    if (commentsRes.ok) {
      const commentsJson = (await commentsRes.json()) as Array<{ body?: string }>;
      comments = commentsJson.map((c) => c.body || '').filter(Boolean);
    }
  } catch {
    // Non-fatal
  }

  // Try to read package.json from repository root to confirm JavaScript/npm package name
  let repoPackageName: string | null = null;
  try {
    const pkgRes = await fetch(`${baseUrl}/repos/${parsed.owner}/${parsed.repo}/contents/package.json`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (pkgRes.ok) {
      const pkgData = (await pkgRes.json()) as { content?: string; encoding?: string };
      if (pkgData.content && pkgData.encoding === 'base64') {
        const decoded = Buffer.from(pkgData.content, 'base64').toString('utf8');
        const parsedPkg = JSON.parse(decoded) as { name?: string };
        if (parsedPkg.name) {
          repoPackageName = parsedPkg.name;
        }
      }
    }
  } catch {
    // Non-fatal
  }

  return {
    owner: parsed.owner,
    repo: parsed.repo,
    repository: parsed.repository,
    issueNumber: parsed.issueNumber,
    title: issueJson.title || `Issue #${parsed.issueNumber}`,
    body: issueJson.body || '',
    author: issueJson.user?.login || 'reporter',
    state: issueJson.state || 'open',
    comments,
    repoPackageName,
  };
}
