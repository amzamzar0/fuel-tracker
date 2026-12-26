/*
  Talking to Google Drive and OneDrive. Each "drive" can list, save, read and delete backup files,
  given a short-lived access token from the helper (see cloud/worker.js).
  The app only ever sees its own backup files:
  - Google Drive: a "Fuel Tracker backups" folder it created (scope drive.file).
  - OneDrive: its own app folder, Apps/<app name> (scope Files.ReadWrite.AppFolder).
*/
export type CloudProviderId = 'google' | 'onedrive';

export interface CloudFile {
  id: string;
  name: string;
  modified: string; // ISO date
  size: number;
}

export interface CloudDrive {
  label: string;
  list(token: string): Promise<CloudFile[]>;
  /** Saves a file, replacing the one with the same name if there is one. */
  save(token: string, name: string, body: Blob): Promise<void>;
  read(token: string, id: string): Promise<string>;
  remove(token: string, id: string): Promise<void>;
}

export class CloudError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

async function call(url: string, token: string, init: RequestInit = {}, fetchFn: typeof fetch = fetch): Promise<Response> {
  let res: Response;
  try {
    res = await fetchFn(url, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  } catch {
    throw new CloudError("Couldn't reach the cloud drive. Check your internet connection.");
  }
  if (res.status === 401) throw new CloudError('The cloud drive sign-in has expired. Connect again in Settings.', 401);
  if (res.status === 403) throw new CloudError('The cloud drive refused access. Connect again in Settings.', 403);
  if (res.status === 507) throw new CloudError('Your cloud drive is full.', 507);
  if (!res.ok) throw new CloudError(`The cloud drive returned an error (${res.status}). Try again later.`, res.status);
  return res;
}

const GOOGLE = 'https://www.googleapis.com/drive/v3';
const GOOGLE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'Fuel Tracker backups';

export function googleDrive(fetchFn: typeof fetch = fetch): CloudDrive {
  let folderId: string | undefined;
  const folder = async (token: string) => {
    if (folderId) return folderId;
    const q = encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const found = (await (await call(`${GOOGLE}/files?q=${q}&fields=files(id)&spaces=drive`, token, {}, fetchFn)).json()) as { files: { id: string }[] };
    if (found.files[0]) return (folderId = found.files[0].id);
    const made = (await (
      await call(`${GOOGLE}/files?fields=id`, token, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }),
      }, fetchFn)
    ).json()) as { id: string };
    return (folderId = made.id);
  };
  const list = async (token: string): Promise<CloudFile[]> => {
    const q = encodeURIComponent(`'${await folder(token)}' in parents and trashed=false`);
    const data = (await (await call(`${GOOGLE}/files?q=${q}&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime desc&pageSize=100`, token, {}, fetchFn)).json()) as {
      files: { id: string; name: string; modifiedTime: string; size?: string }[];
    };
    return data.files.map((f) => ({ id: f.id, name: f.name, modified: f.modifiedTime, size: Number(f.size ?? 0) }));
  };
  return {
    label: 'Google Drive',
    list,
    async save(token, name, body) {
      const existing = (await list(token)).find((f) => f.name === name);
      if (existing) {
        await call(`${GOOGLE_UPLOAD}/files/${existing.id}?uploadType=media`, token, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body }, fetchFn);
        return;
      }
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify({ name, parents: [await folder(token)], mimeType: 'application/json' })], { type: 'application/json' }));
      form.append('file', body);
      await call(`${GOOGLE_UPLOAD}/files?uploadType=multipart&fields=id`, token, { method: 'POST', body: form }, fetchFn);
    },
    async read(token, id) {
      return (await call(`${GOOGLE}/files/${id}?alt=media`, token, {}, fetchFn)).text();
    },
    async remove(token, id) {
      await call(`${GOOGLE}/files/${id}`, token, { method: 'DELETE' }, fetchFn);
    },
  };
}

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive';

export function oneDrive(fetchFn: typeof fetch = fetch): CloudDrive {
  return {
    label: 'OneDrive',
    async list(token) {
      const data = (await (await call(`${GRAPH}/special/approot/children?$select=id,name,lastModifiedDateTime,size&$top=200`, token, {}, fetchFn)).json()) as {
        value: { id: string; name: string; lastModifiedDateTime: string; size: number }[];
      };
      return data.value
        .map((f) => ({ id: f.id, name: f.name, modified: f.lastModifiedDateTime, size: f.size }))
        .sort((a, b) => b.modified.localeCompare(a.modified));
    },
    async save(token, name, body) {
      // Simple upload (up to 250 MB) replaces a file with the same name.
      await call(`${GRAPH}/special/approot:/${encodeURIComponent(name)}:/content`, token, { method: 'PUT', headers: { 'content-type': 'application/json' }, body }, fetchFn);
    },
    async read(token, id) {
      // Ask for a direct download link first: following Graph's redirect isn't allowed from a web page.
      const meta = (await (await call(`${GRAPH}/items/${id}?$select=id,@microsoft.graph.downloadUrl`, token, {}, fetchFn)).json()) as Record<string, string>;
      const url = meta['@microsoft.graph.downloadUrl'];
      if (!url) throw new CloudError("Couldn't download that backup.");
      const res = await fetchFn(url);
      if (!res.ok) throw new CloudError("Couldn't download that backup.");
      return res.text();
    },
    async remove(token, id) {
      await call(`${GRAPH}/items/${id}`, token, { method: 'DELETE' }, fetchFn);
    },
  };
}

export const DRIVE_LABELS: Record<CloudProviderId, string> = { google: 'Google Drive', onedrive: 'OneDrive' };
