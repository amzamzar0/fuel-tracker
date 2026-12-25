import { useMemo, useState } from 'preact/hooks';
import { Card } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { buildInsights } from '../../ai/insights';
import { makeSnapshot } from '../../ai/snapshot';
import type { FuelEntry, MaintenanceRecord, Reminder, Station, Vehicle } from '../../domain/types';
import { useAISettings } from './useAI';
import { AskSheet } from './AskSheet';

/** Free rule-based insights, plus an "Ask AI" button when AI is switched on. */
export function InsightsCard(props: { vehicle: Vehicle; entries: FuelEntry[]; records: MaintenanceRecord[]; reminders: Reminder[]; stations: Station[] }) {
  const settings = useAISettings();
  const [asking, setAsking] = useState(false);
  const insights = useMemo(() => {
    const snapshot = makeSnapshot(props);
    const names = new Map(props.stations.map((s) => [s.id, s.name]));
    return buildInsights(snapshot, (id) => names.get(id) ?? 'One station');
  }, [props.vehicle, props.entries, props.records, props.reminders, props.stations]);

  if (!insights.length && !settings.enabled) return null;

  return (
    <>
      <Card title="Insights">
        {insights.length ? (
          <ul class="insights">
            {insights.map((i) => (
              <li key={i.id} class={i.tone}>
                {i.text}
              </li>
            ))}
          </ul>
        ) : (
          <p class="stat-note" style={{ marginTop: 0 }}>Nothing stands out right now.</p>
        )}
        {settings.enabled && (
          <div style={{ marginTop: '12px' }}>
            <Button variant="secondary" block onClick={() => setAsking(true)}>
              Ask AI about my data
            </Button>
          </div>
        )}
      </Card>
      <AskSheet open={asking} onClose={() => setAsking(false)} />
    </>
  );
}
