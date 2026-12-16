import * as Application from 'expo-application';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';

const GITHUB_LATEST_RELEASE_URL =
  'https://api.github.com/repos/zeeshanbage/HopeFoundation/releases/latest';

// Fallback matches initial package.json version if native version isn't available (e.g. Jest)
const FALLBACK_APP_VERSION = '1.0.0';

export interface ReleaseUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  apkName: string;
  apkUrl: string;
  apkSizeBytes: number;
  releaseNotes: string;
  hasUpdate: boolean;
}

export interface DownloadProgressInfo {
  progress: number; // 0..1
  writtenBytes: number;
  totalBytes: number;
  statusText: string;
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

/**
 * Returns true when candidateVersion is strictly newer than currentVersion.
 */
export function isVersionNewer(
  currentVersion: string,
  candidateVersion: string,
): boolean {
  const curClean = normalizeVersion(currentVersion).replace(/[^0-9.]/g, '');
  const candClean = normalizeVersion(candidateVersion).replace(/[^0-9.]/g, '');

  if (!curClean || !candClean) {
    return false;
  }

  const curParts = curClean.split('.').map(n => parseInt(n, 10) || 0);
  const candParts = candClean.split('.').map(n => parseInt(n, 10) || 0);
  const maxLen = Math.max(curParts.length, candParts.length);

  for (let i = 0; i < maxLen; i++) {
    const c = curParts[i] || 0;
    const n = candParts[i] || 0;
    if (n > c) return true;
    if (c > n) return false;
  }
  return false;
}

export function getInstalledAppVersion(): string {
  return Application.nativeApplicationVersion || FALLBACK_APP_VERSION;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `${kb.toFixed(0)} KB`;
}

export async function checkForAppUpdate(): Promise<ReleaseUpdateInfo> {
  const currentVersion = getInstalledAppVersion();

  const response = await fetch(GITHUB_LATEST_RELEASE_URL, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
  });

  if (!response.ok) {
    throw new Error(`Update check failed (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as {
    tag_name?: string;
    body?: string;
    assets?: Array<{
      name?: string;
      browser_download_url?: string;
      size?: number;
    }>;
  };

  const tagName = String(data.tag_name || '');
  const latestVersion = normalizeVersion(tagName);
  const apkAsset = (data.assets || []).find(
    a =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      typeof a.browser_download_url === 'string',
  );

  if (!latestVersion || !apkAsset || !apkAsset.browser_download_url) {
    throw new Error('No release APK found on GitHub Releases.');
  }

  return {
    currentVersion,
    latestVersion,
    tagName,
    apkName: apkAsset.name || `HopeFoundation_${tagName}.apk`,
    apkUrl: apkAsset.browser_download_url,
    apkSizeBytes: Number(apkAsset.size || 0),
    releaseNotes: String(data.body || '').trim(),
    hasUpdate: isVersionNewer(currentVersion, latestVersion),
  };
}

export async function downloadAndInstallUpdate(
  update: ReleaseUpdateInfo,
  onProgress?: (info: DownloadProgressInfo) => void,
): Promise<void> {
  if (Platform.OS !== 'android') {
    throw new Error('Self-update installation is supported on Android only.');
  }

  const cacheDir = FileSystem.cacheDirectory;
  if (!cacheDir) {
    throw new Error('Local cache directory is unavailable.');
  }

  onProgress?.({
    progress: 0,
    writtenBytes: 0,
    totalBytes: update.apkSizeBytes,
    statusText: 'Preparing local cache...',
  });

  const safeName = update.apkName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const targetPath = `${cacheDir}${safeName}`;

  // Remove stale APK files in cache before downloading
  try {
    const cachedFiles = await FileSystem.readDirectoryAsync(cacheDir);
    for (const file of cachedFiles) {
      if (file.toLowerCase().endsWith('.apk') && file !== safeName) {
        await FileSystem.deleteAsync(`${cacheDir}${file}`, { idempotent: true });
      }
    }
  } catch {
    // Non-fatal cache cleanup
  }

  // Re-download cleanly if file doesn't exist or size mismatches
  let alreadyValid = false;
  try {
    const info = await FileSystem.getInfoAsync(targetPath);
    if (
      info.exists &&
      'size' in info &&
      typeof info.size === 'number' &&
      info.size > 1_000_000 &&
      (update.apkSizeBytes <= 0 || info.size === update.apkSizeBytes)
    ) {
      alreadyValid = true;
    } else if (info.exists) {
      await FileSystem.deleteAsync(targetPath, { idempotent: true });
    }
  } catch {
    // Proceed with fresh download
  }

  if (!alreadyValid) {
    onProgress?.({
      progress: 0,
      writtenBytes: 0,
      totalBytes: update.apkSizeBytes,
      statusText: 'Connecting to GitHub download server...',
    });

    const resumable = FileSystem.createDownloadResumable(
      update.apkUrl,
      targetPath,
      {},
      progressEvent => {
        const total =
          progressEvent.totalBytesExpectedToWrite > 0
            ? progressEvent.totalBytesExpectedToWrite
            : update.apkSizeBytes;
        const progress =
          total > 0
            ? Math.min(1, Math.max(0, progressEvent.totalBytesWritten / total))
            : 0;
        const pct = Math.round(progress * 100);
        const statusText =
          progressEvent.totalBytesWritten === 0
            ? 'Waiting for download stream...'
            : `Downloading... ${pct}% (${formatFileSize(progressEvent.totalBytesWritten)} / ${formatFileSize(total)})`;

        onProgress?.({
          progress,
          writtenBytes: progressEvent.totalBytesWritten,
          totalBytes: total,
          statusText,
        });
      },
    );

    const downloadRes = await resumable.downloadAsync();
    if (!downloadRes || downloadRes.status !== 200) {
      await FileSystem.deleteAsync(targetPath, { idempotent: true });
      throw new Error(
        `Download failed (status ${downloadRes ? downloadRes.status : 'unknown'}).`,
      );
    }
  } else {
    onProgress?.({
      progress: 1,
      writtenBytes: update.apkSizeBytes,
      totalBytes: update.apkSizeBytes,
      statusText: 'Update already downloaded. Opening installer...',
    });
  }

  onProgress?.({
    progress: 1,
    writtenBytes: update.apkSizeBytes,
    totalBytes: update.apkSizeBytes,
    statusText: 'Opening Android installer...',
  });

  const contentUri = await FileSystem.getContentUriAsync(targetPath);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    type: 'application/vnd.android.package-archive',
    flags: 1, // Intent.FLAG_GRANT_READ_URI_PERMISSION
  });
}
