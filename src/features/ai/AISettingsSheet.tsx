import { useEffect, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { SegmentedField, SelectField, SwitchField, TextField } from '../../ui/Field';
import { Button } from '../../ui/Button';
import { forgetAllSecrets, getAISettings, getSecret, previewContext, saveAISettings, setSecret, testConnection, validProxyUrl } from '../../ai/service';
import { AIError, DEFAULT_AI_SETTINGS, MODEL_OPTIONS, type AISettings, type ConnectionMode, type ProviderId, type SharingChoices } from '../../ai/types';

const SHARING_LABELS: { key: keyof SharingChoices; label: string; hint: string }[] = [
  { key: 'vehicleDetails', label: 'Vehicle details', hint: 'Make, model, year, engine, fuel type' },
  { key: 'maintenance', label: 'Maintenance costs', hint: 'Category, date, cost, mileage' },
  { key: 'reminders', label: 'Reminders', hint: 'MOT, service and other due dates' },
  { key: 'stationNames', label: 'Station names', hint: 'Off: shown as Station A, B…' },
  { key: 'notes', label: 'Your notes', hint: 'Free text you typed' },
  { key: 'registration', label: 'Number plate', hint: 'Rarely useful' },
];

/** All AI options in one place. Nothing is sent anywhere until you ask a question or test. */
export function AISettingsSheet(props: { open: boolean; onClose: () => void }) {
  const [draft, setDraft] = useState<AISettings>(DEFAULT_AI_SETTINGS);
  const [secret, setSecretText] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [status, setStatus] = useState<{ tone: 'error' | 'good' | ''; text: string }>({ tone: '', text: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!props.open) return;
    setPreview(null);
    setStatus({ tone: '', text: '' });
    void getAISettings().then(async (s) => {
      setDraft(s);
      setSecretText(await getSecret(s.connection, s.provider));
    });
  }, [props.open]);

  // Switching provider or connection shows the key or code saved for that choice.
  const choose = async (provider: ProviderId, connection: ConnectionMode) => {
    await setSecret(draft.connection, draft.provider, secret);
    setDraft({ ...draft, provider, connection });
    setSecretText(await getSecret(connection, provider));
  };

  const update = (patch: Partial<AISettings>) => setDraft({ ...draft, ...patch });
  const proxyProblem = draft.enabled && draft.connection === 'proxy' && draft.proxyUrl && !validProxyUrl(draft.proxyUrl);

  const save = async () => {
    await saveAISettings(draft);
    await setSecret(draft.connection, draft.provider, secret);
  };

  const done = async () => {
    await save();
    props.onClose();
  };

  const test = async () => {
    setBusy(true);
    setStatus({ tone: '', text: 'Testing…' });
    try {
      await save();
      await testConnection();
      setStatus({ tone: 'good', text: 'Connected. No personal data was sent in this test.' });
    } catch (err) {
      setStatus({ tone: 'error', text: err instanceof AIError ? err.message : 'Test failed.' });
    } finally {
      setBusy(false);
    }
  };

  const showPreview = async () => {
    if (preview) return setPreview(null);
    setPreview(JSON.stringify(await previewContext(draft), null, 2));
  };

  const forget = async () => {
    await forgetAllSecrets();
    setSecretText('');
    setStatus({ tone: 'good', text: 'All keys and access codes removed from this device.' });
  };

  return (
    <Sheet title="AI Assistant" open={props.open} onClose={props.onClose} actionLabel="Done" onAction={done}>
      <List>
        <SwitchField label="Use AI" hint="Off: nothing is ever sent" checked={draft.enabled} onChange={(enabled) => update({ enabled })} />
      </List>
      <SectionFooter>
        The app works fully without AI, and the Dashboard's free insights never use it. AI providers charge per use; you pay them directly.
      </SectionFooter>

      {draft.enabled && (
        <>
          <SectionLabel>Provider</SectionLabel>
          <List>
            <SegmentedField
              label="Provider"
              value={draft.provider}
              onChange={(p) => choose(p, draft.connection)}
              options={[
                { value: 'anthropic', label: 'Claude' },
                { value: 'openai', label: 'OpenAI' },
              ]}
            />
            <SelectField
              label="Model"
              value={draft.models[draft.provider]}
              onChange={(m) => update({ models: { ...draft.models, [draft.provider]: m } })}
              options={MODEL_OPTIONS[draft.provider]}
            />
          </List>

          <SectionLabel>Connection</SectionLabel>
          <List>
            <SegmentedField
              label="Connect via"
              value={draft.connection}
              onChange={(c) => choose(draft.provider, c)}
              options={[
                { value: 'proxy', label: 'My proxy' },
                { value: 'device', label: 'This device' },
              ]}
            />
            {draft.connection === 'proxy' ? (
              <>
                <TextField label="Proxy address" type="url" value={draft.proxyUrl} onChange={(proxyUrl) => update({ proxyUrl })} placeholder="https://…workers.dev" />
                <TextField label="Access code" type="password" value={secret} onChange={setSecretText} placeholder="From your proxy" />
              </>
            ) : (
              <TextField label="API key" type="password" value={secret} onChange={setSecretText} placeholder={draft.provider === 'anthropic' ? 'sk-ant-…' : 'sk-…'} />
            )}
          </List>
          {proxyProblem && <p class="section-footer" style={{ color: 'var(--danger)' }}>The proxy address must start with https://</p>}
          {draft.connection === 'proxy' ? (
            <SectionFooter>
              Recommended. Your real API key stays on your own free proxy (see proxy/README.md). If your phone is lost, change the access code there and this device is cut off.
            </SectionFooter>
          ) : (
            <p class="section-footer ai-warning">
              Not secure: the key is saved in this browser, where anything that gets access to it could read and use it. Only use a key with a low monthly spending limit,
              and remove it here if you stop using AI. It is never included in backups or exports.
            </p>
          )}

          <SectionLabel>What can be shared</SectionLabel>
          <List>
            {SHARING_LABELS.map(({ key, label, hint }) => (
              <SwitchField key={key} label={label} hint={hint} checked={draft.sharing[key]} onChange={(v) => update({ sharing: { ...draft.sharing, [key]: v } })} />
            ))}
          </List>
          <SectionFooter>
            Only a summary of the current vehicle is sent when you ask something: tanks, MPG, spend and prices. Never your location, record ids or the whole database.
          </SectionFooter>

          <div class="sheet-actions">
            <Button variant="secondary" block onClick={showPreview}>
              {preview ? 'Hide preview' : 'Preview what will be shared'}
            </Button>
            {preview && <pre class="preview-json">{preview}</pre>}
            <Button variant="secondary" block onClick={test} disabled={busy}>
              Test connection
            </Button>
            {status.text && <p class={`ai-status ${status.tone}`}>{status.text}</p>}
            <Button variant="danger" block onClick={forget}>
              Remove saved keys and codes
            </Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
