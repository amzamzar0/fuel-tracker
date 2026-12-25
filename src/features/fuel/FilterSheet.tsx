import { Sheet } from '../../ui/Sheet';
import { List } from '../../ui/List';
import { SectionLabel } from '../../ui/Screen';
import { SegmentedField, SelectField, TextField } from '../../ui/Field';
import { Button } from '../../ui/Button';
import { NO_FILTER, type FuelFilter } from '../../domain/filters';

/** Choose which fill-ups the history shows. Changes apply straight away. */
export function FilterSheet(props: {
  open: boolean;
  onClose: () => void;
  filter: FuelFilter;
  onChange: (f: FuelFilter) => void;
  stations: { id: string; name: string }[];
  fuelTypes: string[];
}) {
  const f = props.filter;
  const set = (patch: Partial<FuelFilter>) => props.onChange({ ...f, ...patch });
  return (
    <Sheet title="Filter" open={props.open} onClose={props.onClose} actionLabel="Done" onAction={props.onClose}>
      <SectionLabel>Dates</SectionLabel>
      <List>
        <TextField label="From" type="date" value={f.from ?? ''} onChange={(v) => set({ from: v || undefined })} />
        <TextField label="To" type="date" value={f.to ?? ''} onChange={(v) => set({ to: v || undefined })} />
      </List>

      <SectionLabel>Purchase</SectionLabel>
      <List>
        <SelectField
          label="Station"
          value={f.stationId ?? ''}
          onChange={(v) => set({ stationId: v || undefined })}
          options={[{ value: '', label: 'All stations' }, ...props.stations.map((s) => ({ value: s.id, label: s.name }))]}
        />
        <SelectField
          label="Fuel"
          value={f.fuelType ?? ''}
          onChange={(v) => set({ fuelType: v || undefined })}
          options={[{ value: '', label: 'All fuel types' }, ...props.fuelTypes.map((t) => ({ value: t, label: t }))]}
        />
        <SegmentedField
          label="Fill"
          value={f.fill}
          onChange={(v) => set({ fill: v })}
          options={[
            { value: 'all', label: 'All' },
            { value: 'full', label: 'Full' },
            { value: 'partial', label: 'Partial' },
          ]}
        />
      </List>

      <div class="sheet-actions">
        <Button variant="secondary" block onClick={() => props.onChange(NO_FILTER)}>
          Clear filters
        </Button>
      </div>
    </Sheet>
  );
}
