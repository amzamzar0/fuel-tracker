import { useEffect, useRef, useState } from 'preact/hooks';
import { Screen, SectionLabel, SectionFooter } from '../../ui/Screen';
import { List, Row } from '../../ui/List';
import { Segmented, SelectField } from '../../ui/Field';
import { IconArchive, IconCloud, IconDashboard, IconDownload, IconInfo, IconPalette, IconReceipt, IconSparkle, IconTrash } from '../../app/icons';
import { hrefFor } from '../../app/router';
import { loadThemePref, saveThemePref, type ThemePref } from '../../app/theme';
import { daysSinceBackup, validateBackup, type BackupFile, type BackupSummary } from '../../domain/backup';
import { formatNumber } from '../../domain/units';
import { useBackupStatus } from '../../data/hooks';
import { backUpNow, setBackupIntervalDays, storageInfo } from '../../data/backupService';
import { RestoreSheet } from './RestoreSheet';
import { ExportSheet } from './ExportSheet';
import { DeleteAllSheet } from './DeleteAllSheet';
import { LayoutSheet } from './LayoutSheet';
import { BackupPartsSheet } from './BackupPartsSheet';
import { CloudSheet, useCloudSettings } from './CloudSheet';
import { DRIVE_LABELS } from '../../cloud/drives';
import { useLayout } from '../../app/layout';
import { layoutLabel } from '../../domain/layout';
import { AISettingsSheet } from '../ai/AISettingsSheet';
import { useAISettings } from '../ai/useAI';

export function lastBackupText(lastBackupAt?: string): string {
  const days = daysSinceBackup(lastBackupAt);
  if (days === null) return 'Never backed up';
  if (days === 0) return 'Last backup: today';
  return `Last backup: ${days} day${days === 1 ? '' : 's'} ago`;
}

export function SettingsScreen() {
  const [theme, setTheme] = useState<ThemePref>(loadThemePref);
  const layout = useLayout();
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [partsOpen, setPartsOpen] = useState(false);
  // Opens straight onto Cloud backup when coming back from signing in to Google or Microsoft.
  const [cloudOpen, setCloudOpen] = useState(() => {
    const back = /[?&]cloud(-error)?=/.test(location.hash) || sessionStorage.getItem('ft-cloud-return') === '1';
    sessionStorage.removeItem('ft-cloud-return');
    return back;
  });
  const cloud = useCloudSettings();
  const cloudText = cloud.code && cloud.provider
    ? `${DRIVE_LABELS[cloud.provider]}${cloud.lastError ? ': needs attention' : cloud.lastBackupAt ? `, backed up ${lastBackupText(cloud.lastBackupAt).replace(/^Last backup: /, '')}` : ''}`
    : 'Off';
  const backup = useBackupStatus();
  const fileInput = useRef<HTMLInputElement>(null);
  const [restore, setRestore] = useState<{ backup: BackupFile; summary: BackupSummary } | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const ai = useAISettings();
  const [storage, setStorage] = useState<{ usedBytes?: number; persisted?: boolean }>({});

  useEffect(() => {
    void storageInfo().then(setStorage);
  }, [restore, deleting]);

  const changeTheme = (pref: ThemePref) => {
    setTheme(pref);
    saveThemePref(pref);
  };

  // Reads the chosen file and checks it before showing the restore options.
  const onFileChosen = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // so choosing the same file again still triggers this
    if (!file) return;
    setRestoreError('');
    const result = validateBackup(await file.text());
    if (result.ok) setRestore({ backup: result.backup, summary: result.summary });
    else setRestoreError(result.error);
  };

  return (
    <Screen title="Settings">
      <SectionLabel>Use the app for</SectionLabel>
      <List>
        <Row title="Tabs and start screen" subtitle={layoutLabel(layout)} icon={<IconDashboard />} iconColor="#007aff" onClick={() => setLayoutOpen(true)} />
      </List>
      <SectionFooter>Pick a preset such as fuel and MPG or business expenses, or choose your own tabs.</SectionFooter>
      <LayoutSheet open={layoutOpen} onClose={() => setLayoutOpen(false)} />

      <SectionLabel>Appearance</SectionLabel>
      <List>
        <Row
          title="Theme"
          icon={<IconPalette />}
          iconColor="#5856d6"
          trailing={
            <div style={{ width: '200px' }}>
              <Segmented
                label="Theme"
                value={theme}
                onChange={changeTheme}
                options={[
                  { value: 'system', label: 'Auto' },
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
              />
            </div>
          }
        />
      </List>

      <SectionLabel>Backup</SectionLabel>
      <List>
        <Row title="Back up now" subtitle={lastBackupText(backup.lastBackupAt)} icon={<IconDownload />} iconColor="#34c759" onClick={() => backUpNow()} />
        <Row title="Restore from backup" subtitle="Merge or replace from a backup file" icon={<IconDownload />} iconColor="#8e8e93" onClick={() => fileInput.current?.click()} />
        <Row title="Cloud backup" subtitle={cloudText} icon={<IconCloud />} iconColor="#007aff" onClick={() => setCloudOpen(true)} />
        <Row title="What to back up" subtitle="Choose what goes into backups" icon={<IconArchive />} iconColor="#ff9500" onClick={() => setPartsOpen(true)} />
        <SelectField
          label="Remind me"
          value={String(backup.intervalDays)}
          onChange={(v) => setBackupIntervalDays(Number(v))}
          options={[
            { value: '0', label: 'Never' },
            { value: '7', label: 'Every week' },
            { value: '14', label: 'Every 2 weeks' },
            { value: '30', label: 'Every month' },
          ]}
        />
      </List>
      <BackupPartsSheet open={partsOpen} onClose={() => setPartsOpen(false)} />
      <CloudSheet
        open={cloudOpen}
        onClose={() => setCloudOpen(false)}
        onWhatToBackUp={() => {
          setCloudOpen(false);
          setPartsOpen(true);
        }}
        onRestore={(text) => {
          const result = validateBackup(text);
          if (result.ok) {
            setCloudOpen(false);
            setRestore({ backup: result.backup, summary: result.summary });
          } else setRestoreError(result.error);
        }}
      />
      <input ref={fileInput} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={onFileChosen} />
      {restoreError ? (
        <p class="section-footer" style={{ color: 'var(--danger)' }}>
          {restoreError}
        </p>
      ) : (
        <SectionFooter>Save backups to Files or iCloud Drive. Restoring one also moves your data to another device or browser.</SectionFooter>
      )}

      <SectionLabel>Your data</SectionLabel>
      <List>
        <Row title="Receipts and tax" subtitle="Receipts, business mileage, tax-year totals" icon={<IconReceipt />} iconColor="#af52de" onClick={() => (location.hash = hrefFor('receipts'))} />
        <Row title="Export spreadsheets" subtitle="CSV by person and UK tax year" icon={<IconDownload />} iconColor="#007aff" onClick={() => setExporting(true)} />
        <Row title={<span style={{ color: 'var(--danger)' }}>Delete all data</span>} icon={<IconTrash />} iconColor="#ff3b30" onClick={() => setDeleting(true)} />
      </List>
      <SectionFooter>
        Everything is stored only on this device. Nothing is uploaded.
        {storage.usedBytes != null && ` Using ${formatNumber(storage.usedBytes / 1024 / 1024, 1)} MB.`}
        {storage.persisted === false && ' Your browser may clear this storage if space runs low, so keep backups.'}
      </SectionFooter>

      <SectionLabel>AI assistant</SectionLabel>
      <List>
        <Row
          title="AI assistant"
          subtitle={ai.enabled ? `On · ${ai.provider === 'anthropic' ? 'Claude' : 'OpenAI'} via ${ai.connection === 'proxy' ? 'your proxy' : 'key on device'}` : 'Off'}
          icon={<IconSparkle />}
          iconColor="#af52de"
          onClick={() => setAiOpen(true)}
        />
      </List>
      <SectionFooter>Optional. The app works fully without AI, and nothing is sent anywhere while it's off.</SectionFooter>

      <SectionLabel>About</SectionLabel>
      <List>
        <Row title="Version" detail={__APP_VERSION__} icon={<IconInfo />} iconColor="#8e8e93" />
        <Row title="Privacy" detail="No tracking, no ads" icon={<IconInfo />} iconColor="#8e8e93" />
      </List>

      <RestoreSheet open={!!restore} onClose={() => setRestore(null)} backup={restore?.backup} summary={restore?.summary} />
      <ExportSheet open={exporting} onClose={() => setExporting(false)} />
      <DeleteAllSheet open={deleting} onClose={() => setDeleting(false)} />
      <AISettingsSheet open={aiOpen} onClose={() => setAiOpen(false)} />
    </Screen>
  );
}
