/*
  Automatic backups to Google Drive or OneDrive.

  - You choose the drive and connect once in Settings. The sign-in is kept by your helper
    (cloud/worker.js); this phone only keeps a random connection code.
  - Backups use the same "What to back up" choices as backup files.
  - They run when the app opens, when you come back to it, and a minute after you save something
    (iPhone web apps can't run in the background), at most every 30 minutes, and only if something changed.
  - The newest backups are kept (10 by default); older ones are deleted. Nothing else in your drive is touched.
*/
import { db } from '../data/db';
import { createBackup } from '../data/backupService';
import { backupFileName, RECORD_TABLES } from '../domain/backup';
import { AUTO_BACKUP_DELAY_MS, filesToPrune, readCloudReturn, shouldAutoBackup } from '../domain/autoBackup';
import { CloudError, googleDrive, oneDrive, type CloudDrive, type CloudFile, type CloudProviderId } from './drives';

export interface CloudSettings {
  provider?: CloudProviderId;
  helperUrl: string;
  /** Connection code from the helper. Kept on this device only (never in backups). */
  code?: string;
  keep: number;
  lastBackupAt?: string;
  lastFile?: string;
  lastError?: string;
}

const KEY = 'cloudBackup';
const CHANGE_KEY = 'ft-last-change';
export const DEFAULT_CLOUD: CloudSettings = { helperUrl: '', keep: 10 };

export async function getCloudSettings(): Promise<CloudSettings> {
  return { ...DEFAULT_CLOUD, ...((await db.meta.get(KEY))?.value as Partial<CloudSettings> | undefined) };
}

export async function saveCloudSettings(patch: Partial<CloudSettings>): Promise<CloudSettings> {
  const next = { ...(await getCloudSettings()), ...patch };
  await db.meta.put({ key: KEY, value: next });
  return next;
}

export function validHelperUrl(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== 'https:' && u.hostname !== 'localhost') return null;
    return u.origin;
  } catch {
    return null;
  }
}

const drives: Record<CloudProviderId, CloudDrive> = { google: googleDrive(), onedrive: oneDrive() };
let cached: { token: string; until: number; code: string } | undefined;

async function accessToken(s: CloudSettings): Promise<string> {
  if (!s.code || !s.provider) throw new CloudError('Connect a cloud drive first.');
  if (cached && cached.code === s.code && cached.until > Date.now()) return cached.token;
  const helper = validHelperUrl(s.helperUrl);
  if (!helper) throw new CloudError('Add your backup helper address in Settings.');
  let res: Response;
  try {
    res = await fetch(`${helper}/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: s.code }) });
  } catch {
    throw new CloudError("Couldn't reach your backup helper. Check your internet connection.");
  }
  if (res.status === 401) {
    await saveCloudSettings({ code: undefined });
    throw new CloudError('The cloud drive needs connecting again (the sign-in ended). Tap Connect in Settings.', 401);
  }
  if (!res.ok) throw new CloudError(`Your backup helper returned an error (${res.status}).`);
  const data = (await res.json()) as { accessToken: string; expiresIn: number };
  cached = { token: data.accessToken, until: Date.now() + (data.expiresIn - 120) * 1000, code: s.code };
  return data.accessToken;
}

/** Goes to Google or Microsoft to sign in. The helper sends you back to Settings afterwards. */
export async function connectCloud(provider: CloudProviderId, helperUrl: string): Promise<void> {
  const helper = validHelperUrl(helperUrl);
  if (!helper) throw new CloudError('Enter your backup helper address first (it starts with https://).');
  await saveCloudSettings({ provider, helperUrl: helper, lastError: undefined });
  location.href = `${helper}/auth/${provider}/start`;
}

/** Picks up the result of signing in, if the address has one, and tidies the address. */
export async function handleCloudReturn(): Promise<void> {
  const r = readCloudReturn(location.hash);
  if (!r) return;
  history.replaceState(null, '', `${location.pathname}#/settings`);
  sessionStorage.setItem('ft-cloud-return', '1'); // Settings opens Cloud backup to show the result
  if (r.code && (r.provider === 'google' || r.provider === 'onedrive')) {
    cached = undefined;
    await saveCloudSettings({ code: r.code, provider: r.provider, lastError: undefined, lastBackupAt: undefined });
    void backUpToCloud().catch(() => {});
  } else if (r.error) {
    await saveCloudSettings({ lastError: `${r.error}.` });
  }
}

export async function disconnectCloud(): Promise<void> {
  const s = await getCloudSettings();
  const helper = validHelperUrl(s.helperUrl);
  if (s.code && helper) {
    // Asks the helper to delete the stored sign-in (and, for Google, cancel it).
    await fetch(`${helper}/disconnect`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: s.code }) }).catch(() => {});
  }
  cached = undefined;
  await saveCloudSettings({ code: undefined, lastBackupAt: undefined, lastFile: undefined, lastError: undefined });
}

let running: Promise<string> | undefined;

/** Backs up now. Returns the file name used. Errors are saved so Settings can show them. */
export function backUpToCloud(): Promise<string> {
  running ??= (async () => {
    const s = await getCloudSettings();
    try {
      const token = await accessToken(s);
      const drive = drives[s.provider!];
      const backup = await createBackup();
      const name = backupFileName(new Date(), !!backup.includes);
      await drive.save(token, name, new Blob([JSON.stringify(backup)], { type: 'application/json' }));
      const stale = filesToPrune(await drive.list(token), s.keep);
      for (const id of stale) await drive.remove(token, id);
      await saveCloudSettings({ lastBackupAt: new Date().toISOString(), lastFile: name, lastError: undefined });
      return name;
    } catch (err) {
      const message = err instanceof CloudError ? err.message : 'The cloud backup failed. It will try again later.';
      await saveCloudSettings({ lastError: message });
      throw err;
    }
  })().finally(() => (running = undefined));
  return running;
}

export async function listCloudBackups(): Promise<CloudFile[]> {
  const s = await getCloudSettings();
  const files = await drives[s.provider!].list(await accessToken(s));
  return files.filter((f) => f.name.endsWith('.json'));
}

export async function readCloudBackup(id: string): Promise<string> {
  const s = await getCloudSettings();
  return drives[s.provider!].read(await accessToken(s), id);
}

async function maybeBackUp(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const s = await getCloudSettings();
  const due = shouldAutoBackup({ connected: !!(s.code && s.provider), lastBackupAt: s.lastBackupAt, lastChangeAt: localStorage.getItem(CHANGE_KEY) ?? undefined, now: new Date() });
  if (due) await backUpToCloud().catch(() => {});
}

let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleCheck(delay: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void maybeBackUp(), delay);
}

/** Starts watching for changes. Called once when the app starts. */
export function startAutoBackup(): void {
  const markChanged = () => {
    localStorage.setItem(CHANGE_KEY, new Date().toISOString());
    scheduleCheck(AUTO_BACKUP_DELAY_MS);
  };
  for (const name of RECORD_TABLES) {
    const t = db.table(name);
    t.hook('creating', markChanged);
    t.hook('updating', markChanged);
    t.hook('deleting', markChanged);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleCheck(3000);
  });
  window.addEventListener('online', () => scheduleCheck(3000));
  scheduleCheck(5000);
  void handleCloudReturn();
}
