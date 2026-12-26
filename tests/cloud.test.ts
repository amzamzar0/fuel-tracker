import { describe, expect, it } from 'vitest';
import { filesToPrune, readCloudReturn, shouldAutoBackup } from '../src/domain/autoBackup';
import { googleDrive, oneDrive, CloudError } from '../src/cloud/drives';

describe('when to back up automatically', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  it('needs a connected drive', () => {
    expect(shouldAutoBackup({ connected: false, now })).toBe(false);
    expect(shouldAutoBackup({ connected: true, now })).toBe(true); // first backup
  });
  it('only backs up after a change, and not too often', () => {
    const last = '2026-12-26T11:00:00Z';
    expect(shouldAutoBackup({ connected: true, now, lastBackupAt: last })).toBe(false);
    expect(shouldAutoBackup({ connected: true, now, lastBackupAt: last, lastChangeAt: '2026-12-26T10:00:00Z' })).toBe(false);
    expect(shouldAutoBackup({ connected: true, now, lastBackupAt: last, lastChangeAt: '2026-12-26T11:30:00Z' })).toBe(true);
    expect(shouldAutoBackup({ connected: true, now, lastBackupAt: '2026-12-26T11:50:00Z', lastChangeAt: '2026-12-26T11:55:00Z' })).toBe(false);
  });
});

describe('keeping the newest backups', () => {
  it('deletes only older backup files, never anything else', () => {
    const files = [
      { id: 'a', name: 'fuel-tracker-backup-2026-12-01.json', modified: '2026-12-01' },
      { id: 'b', name: 'fuel-tracker-backup-2026-12-02-partial.json', modified: '2026-12-02' },
      { id: 'c', name: 'fuel-tracker-backup-2026-12-03.json', modified: '2026-12-03' },
      { id: 'd', name: 'my holiday photos.json', modified: '2020-01-01' },
    ];
    expect(filesToPrune(files, 2)).toEqual(['a']);
    expect(filesToPrune(files, 0)).toEqual(['b', 'a']); // always keeps at least one
  });
});

describe('coming back from signing in', () => {
  it('reads the connection code or the error from the address', () => {
    expect(readCloudReturn('#/settings?cloud=abc123&provider=google')).toEqual({ code: 'abc123', provider: 'google', error: undefined });
    expect(readCloudReturn('#/settings?cloud-error=Sign-in+was+cancelled')).toMatchObject({ error: 'Sign-in was cancelled' });
    expect(readCloudReturn('#/settings')).toBeNull();
    expect(readCloudReturn('#/fuel?x=1')).toBeNull();
  });
});

function fakeFetch(routes: [RegExp, (init: RequestInit) => Response][]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const hit = routes.find(([re]) => re.test(`${init.method ?? 'GET'} ${url}`));
    return hit ? hit[1](init) : new Response('nope', { status: 404 });
  }) as unknown as typeof fetch;
  return { f, calls };
}
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('Google Drive', () => {
  it('creates its folder once, then uploads into it', async () => {
    const { f, calls } = fakeFetch([
      [/GET .*files\?q=name/, () => ok({ files: [] })],
      [/POST .*\/drive\/v3\/files\?fields=id/, () => ok({ id: 'folder1' })],
      [/GET .*in%20parents|GET .*in parents/, () => ok({ files: [] })],
      [/POST .*upload\/drive\/v3\/files\?uploadType=multipart/, () => ok({ id: 'file1' })],
    ]);
    await googleDrive(f).save('tok', 'fuel-tracker-backup-2026-12-26.json', new Blob(['{}']));
    expect(calls.map((c) => `${c.init.method ?? 'GET'} ${c.url.split('?')[0]}`)).toEqual([
      'GET https://www.googleapis.com/drive/v3/files',
      'POST https://www.googleapis.com/drive/v3/files',
      'GET https://www.googleapis.com/drive/v3/files',
      'POST https://www.googleapis.com/upload/drive/v3/files',
    ]);
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer tok');
  });
  it('replaces a backup with the same name instead of making a copy', async () => {
    const { f, calls } = fakeFetch([
      [/GET .*files\?q=name/, () => ok({ files: [{ id: 'folder1' }] })],
      [/GET .*parents/, () => ok({ files: [{ id: 'f9', name: 'b.json', modifiedTime: '2026-12-26', size: '10' }] })],
      [/PATCH .*files\/f9\?uploadType=media/, () => ok({})],
    ]);
    await googleDrive(f).save('tok', 'b.json', new Blob(['{}']));
    expect(calls.at(-1)!.init.method).toBe('PATCH');
  });
  it('explains an expired sign-in', async () => {
    const { f } = fakeFetch([[/GET/, () => new Response('', { status: 401 })]]);
    await expect(googleDrive(f).list('tok')).rejects.toThrow(CloudError);
  });
});

describe('OneDrive', () => {
  it('saves into its own app folder and downloads through a direct link', async () => {
    const { f, calls } = fakeFetch([
      [/PUT .*special\/approot:\/fuel-tracker-backup-2026-12-26\.json:\/content/, () => ok({})],
      [/GET .*items\/x1\?/, () => ok({ '@microsoft.graph.downloadUrl': 'https://download.example/x1' })],
      [/GET https:\/\/download\.example\/x1/, () => new Response('{"format":"fuel-tracker-backup"}')],
    ]);
    const d = oneDrive(f);
    await d.save('tok', 'fuel-tracker-backup-2026-12-26.json', new Blob(['{}']));
    expect(await d.read('tok', 'x1')).toContain('fuel-tracker-backup');
    expect(calls[2].init.headers).toBeUndefined(); // the token isn't sent to the download host
  });
});
