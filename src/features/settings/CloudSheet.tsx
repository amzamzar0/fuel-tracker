import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List, Row } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { SelectField, TextField } from '../../ui/Field';
import { Button } from '../../ui/Button';
import { ConfirmButton } from '../../ui/ConfirmButton';
import { IconDownload } from '../../app/icons';
import { useLive } from '../../data/useLive';
import { formatDateTime } from '../../domain/units';
import { DRIVE_LABELS, type CloudFile, type CloudProviderId } from '../../cloud/drives';
import {
  backUpToCloud,
  connectCloud,
  DEFAULT_CLOUD,
  disconnectCloud,
  getCloudSettings,
  listCloudBackups,
  readCloudBackup,
  saveCloudSettings,
} from '../../cloud/service';

export function useCloudSettings() {
  return useLive(getCloudSettings, [], DEFAULT_CLOUD);
}

/** Settings > Cloud backup: pick Google Drive or OneDrive, connect once, then it backs up by itself. */
export function CloudSheet(props: { open: boolean; onClose: () => void; onRestore: (text: string) => void; onWhatToBackUp: () => void }) {
  const s = useCloudSettings();
  const [provider, setProvider] = useState<'' | CloudProviderId>('');
  const [helper, setHelper] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<CloudFile[] | null>(null);

  useEffect(() => {
    if (!props.open) return;
    setProvider(s.provider ?? '');
    setHelper(s.helperUrl);
    setMessage('');
    setFiles(null);
  }, [props.open]);

  const connected = !!(s.code && s.provider);
  const label = s.provider ? DRIVE_LABELS[s.provider] : 'your cloud drive';

  const run = async (what: string, job: () => Promise<void>) => {
    setBusy(what);
    setMessage('');
    try {
      await job();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy('');
    }
  };

  return (
    <Sheet title="Cloud Backup" open={props.open} onClose={props.onClose} actionLabel="Done" onAction={props.onClose}>
      {connected ? (
        <>
          <SectionLabel>Connected</SectionLabel>
          <List>
            <Row title={DRIVE_LABELS[s.provider!]} subtitle={s.lastBackupAt ? `Last backup ${formatDateTime(s.lastBackupAt)}` : 'No backup yet'} />
          </List>
          {s.lastError ? (
            <p class="ai-status error">{s.lastError}</p>
          ) : (
            <SectionFooter>
              Backs up by itself when you open the app and a minute after you save something, if anything changed. Keeps the newest {s.keep} backups
              {s.provider === 'google' ? ' in the "Fuel Tracker backups" folder' : ' in your OneDrive Apps folder'}. You can see them in the {label} app, and in
              the iPhone Files app once {label} is added there.
            </SectionFooter>
          )}
          <div class="sheet-actions">
            <Button block disabled={!!busy} onClick={() => run('backup', async () => setMessage(`Backed up as ${await backUpToCloud()}.`))}>
              {busy === 'backup' ? 'Backing up…' : 'Back up now'}
            </Button>
          </div>
          <List>
            <SelectField
              label="Keep"
              value={String(s.keep)}
              onChange={(v) => void saveCloudSettings({ keep: Number(v) })}
              options={[5, 10, 30, 100].map((n) => ({ value: String(n), label: `Newest ${n} backups` }))}
            />
            <Row title="What to back up" subtitle="Same choices as backup files" onClick={props.onWhatToBackUp} />
          </List>

          <SectionLabel>Restore</SectionLabel>
          {files === null ? (
            <div class="sheet-actions">
              <Button variant="secondary" block disabled={!!busy} onClick={() => run('list', async () => setFiles(await listCloudBackups()))}>
                {busy === 'list' ? 'Looking…' : `Restore from ${label}`}
              </Button>
            </div>
          ) : files.length === 0 ? (
            <SectionFooter>No backups found in {label} yet.</SectionFooter>
          ) : (
            <List>
              {files.slice(0, 30).map((f) => (
                <Row
                  key={f.id}
                  icon={<IconDownload />}
                  iconColor="#8e8e93"
                  title={f.name.replace(/^fuel-tracker-backup-/, '').replace(/\.json$/, '')}
                  subtitle={`${formatDateTime(f.modified)} · ${Math.max(1, Math.round(f.size / 1024))} KB`}
                  onClick={() => run('read', async () => props.onRestore(await readCloudBackup(f.id)))}
                />
              ))}
            </List>
          )}

          <div class="sheet-actions">
            <ConfirmButton label={`Disconnect ${label}`} confirmLabel="Tap again to disconnect" onConfirm={() => run('disconnect', disconnectCloud)} />
          </div>
          <SectionFooter>Stops automatic backups and deletes the stored sign-in. Backups already in {label} stay there.</SectionFooter>
        </>
      ) : (
        <>
          <SectionLabel>Back up to</SectionLabel>
          <List>
            <SelectField
              label="Cloud drive"
              value={provider}
              onChange={setProvider}
              options={[
                { value: '', label: 'Off' },
                { value: 'google', label: 'Google Drive' },
                { value: 'onedrive', label: 'OneDrive' },
              ]}
            />
            {provider && <TextField label="Helper address" type="url" value={helper} onChange={setHelper} placeholder="https://fuel-backup.you.workers.dev" />}
          </List>
          <SectionFooter>
            {provider
              ? 'The helper is your own small Cloudflare Worker that keeps the sign-in (see the setup guide). The app can only see its own backup files, nothing else in your drive.'
              : 'Automatic backups to Google Drive or OneDrive. Backup files (Settings > Back up now) still work without this.'}
          </SectionFooter>
          {s.lastError && <p class="ai-status error">{s.lastError}</p>}
          {provider && (
            <div class="sheet-actions">
              <Button block disabled={!!busy || !helper.trim()} onClick={() => run('connect', () => connectCloud(provider, helper))}>
                Connect {DRIVE_LABELS[provider]}
              </Button>
            </div>
          )}
        </>
      )}
      {message && <p class="notice">{message}</p>}
    </Sheet>
  );
}
