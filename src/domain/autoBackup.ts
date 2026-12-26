/*
  When to back up to the cloud automatically.
  iPhone web apps can't run in the background, so the app checks when it opens, when you come
  back to it, and a short while after you save something.
*/
export const AUTO_BACKUP_DELAY_MS = 60_000; // wait a minute after a change, so a burst of edits makes one backup
export const MIN_GAP_MINUTES = 30; // never more often than this

export function shouldAutoBackup(s: { connected: boolean; lastBackupAt?: string; lastChangeAt?: string; now: Date; minGapMinutes?: number }): boolean {
  if (!s.connected) return false;
  if (!s.lastBackupAt) return true; // never backed up yet
  if (!s.lastChangeAt || s.lastChangeAt <= s.lastBackupAt) return false; // nothing new
  const gap = (s.now.getTime() - new Date(s.lastBackupAt).getTime()) / 60000;
  return gap >= (s.minGapMinutes ?? MIN_GAP_MINUTES);
}

/** Backup files to delete so only the newest `keep` remain. Other files are never touched. */
export function filesToPrune(files: { id: string; name: string; modified: string }[], keep: number): string[] {
  return files
    .filter((f) => /^fuel-tracker-backup-\d{4}-\d{2}-\d{2}(-partial)?\.json$/.test(f.name))
    .sort((a, b) => b.modified.localeCompare(a.modified))
    .slice(Math.max(1, keep))
    .map((f) => f.id);
}

/** Reads the connection code the helper adds to the address after signing in, e.g. #/settings?cloud=abc&provider=google */
export function readCloudReturn(hash: string): { code?: string; provider?: string; error?: string } | null {
  const q = hash.split('?')[1];
  if (!q) return null;
  const p = new URLSearchParams(q);
  if (!p.has('cloud') && !p.has('cloud-error')) return null;
  return { code: p.get('cloud') ?? undefined, provider: p.get('provider') ?? undefined, error: p.get('cloud-error') ?? undefined };
}
