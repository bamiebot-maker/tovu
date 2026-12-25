import type { RunnerPackageSpec } from '../shared/types.js';

interface NpmRegistryMetadata {
  name: string;
  'dist-tags'?: { latest?: string };
  versions?: Record<string, { version: string; dist?: { tarball?: string } }>;
}

const metadataCache = new Map<string, NpmRegistryMetadata>();
const tarballCache = new Map<string, string>();

async function fetchNpmMetadata(packageName: string): Promise<NpmRegistryMetadata> {
  const cached = metadataCache.get(packageName);
  if (cached) return cached;

  const encoded = encodeURIComponent(packageName).replace('%40', '@');
  const res = await fetch(`https://registry.npmjs.org/${encoded}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });

  if (res.status === 404) {
    throw new Error(`npm package "${packageName}" was not found on registry.npmjs.org.`);
  }
  if (!res.ok) {
    throw new Error(`npm registry error (${res.status}) for "${packageName}".`);
  }

  const data = (await res.json()) as NpmRegistryMetadata;
  metadataCache.set(packageName, data);
  return data;
}

function resolveVersion(meta: NpmRegistryMetadata, requested: string | null): string {
  const versions = Object.keys(meta.versions || {});
  const latest = meta['dist-tags']?.latest || versions[versions.length - 1];
  if (!requested) return latest;

  const cleaned = requested.replace(/^[v^~=\s]+/, '').trim();
  if (meta.versions?.[cleaned]) return cleaned;

  // Match prefix (e.g. "4.17" -> first matching 4.17.x)
  const prefixMatch = versions.find((v) => v.startsWith(`${cleaned}.`));
  if (prefixMatch) return prefixMatch;

  return latest;
}

async function downloadTarballBase64(tarballUrl: string): Promise<string> {
  const cached = tarballCache.get(tarballUrl);
  if (cached) return cached;

  const res = await fetch(tarballUrl, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) {
    throw new Error(`Failed to download npm tarball (${res.status}): ${tarballUrl}`);
  }
  const arrBuf = await res.arrayBuffer();
  const base64 = Buffer.from(arrBuf).toString('base64');
  tarballCache.set(tarballUrl, base64);
  return base64;
}

export async function prepareNpmPackagesForRunner(
  packageName: string,
  requestedReportedVersion: string | null
): Promise<{
  reportedPackage: RunnerPackageSpec;
  latestPackage: RunnerPackageSpec | null;
  resolvedReportedVersion: string;
  resolvedLatestVersion: string;
}> {
  const meta = await fetchNpmMetadata(packageName);
  const latestVersion = meta['dist-tags']?.latest;
  if (!latestVersion || !meta.versions?.[latestVersion]?.dist?.tarball) {
    throw new Error(`Unable to resolve latest release tarball for "${packageName}".`);
  }

  const reportedVersion = resolveVersion(meta, requestedReportedVersion);
  const reportedTarballUrl = meta.versions?.[reportedVersion]?.dist?.tarball;
  const latestTarballUrl = meta.versions[latestVersion].dist!.tarball!;

  if (!reportedTarballUrl) {
    throw new Error(`No tarball URL found for ${packageName}@${reportedVersion}.`);
  }

  const reportedTarballBase64 = await downloadTarballBase64(reportedTarballUrl);
  const reportedPackage: RunnerPackageSpec = {
    name: packageName,
    version: reportedVersion,
    tarballBase64: reportedTarballBase64,
  };

  let latestPackage: RunnerPackageSpec | null = null;
  if (latestVersion !== reportedVersion) {
    const latestTarballBase64 = await downloadTarballBase64(latestTarballUrl);
    latestPackage = {
      name: packageName,
      version: latestVersion,
      tarballBase64: latestTarballBase64,
    };
  }

  return {
    reportedPackage,
    latestPackage,
    resolvedReportedVersion: reportedVersion,
    resolvedLatestVersion: latestVersion,
  };
}
