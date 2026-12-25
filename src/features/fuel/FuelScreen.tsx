import { useMemo, useState } from 'preact/hooks';
import { Screen, SectionFooter } from '../../ui/Screen';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { Button, IconButton } from '../../ui/Button';
import { Segmented } from '../../ui/Field';
import { List, Row } from '../../ui/List';
import { IconCar, IconFuel, IconPlus } from '../../app/icons';
import { useActiveVehicle, useFuelData, useStations } from '../../data/hooks';
import { VehicleSwitcher } from '../vehicles/VehicleSwitcher';
import { tankByEntryId, type Tank } from '../../domain/mpg';
import { filterEntries, isFiltered, NO_FILTER, type FuelFilter } from '../../domain/filters';
import { fuelTypesUsed } from '../../domain/stats';
import type { FuelEntry } from '../../domain/types';
import { formatDate, formatDateTime, formatNumber, formatPounds } from '../../domain/units';
import { FuelEntrySheet } from './FuelEntrySheet';
import { FilterSheet } from './FilterSheet';
import { TankBadge } from './TankBadge';
import { VehicleSheet } from '../vehicles/VehicleSheet';

function tankHeading(t: Tank): string {
  if (t.status === 'baseline') return 'Starting point';
  if (t.status === 'in-progress') return 'Current tank';
  const parts = [`${formatDate(t.startDateTime!)} to ${formatDate(t.endDateTime!)}`];
  if (t.miles != null) parts.push(`${formatNumber(t.miles)} mi`);
  parts.push(`${formatNumber(t.litres, 2)} L`, formatPounds(t.costPence));
  return parts.join(' · ');
}

/** Short description of the active filters, e.g. "Texaco · E10 · from 1 Dec 2026". */
function describeFilter(f: FuelFilter, stationName: Map<string, string>): string {
  return [
    f.stationId && stationName.get(f.stationId),
    f.fuelType,
    f.fill !== 'all' && (f.fill === 'full' ? 'Full fills' : 'Partial fills'),
    f.from && `from ${formatDate(f.from)}`,
    f.to && `to ${formatDate(f.to)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function FuelScreen() {
  const vehicle = useActiveVehicle();
  const { entries, tanks, summary } = useFuelData(vehicle);
  const stations = useStations();
  const [filter, setFilter] = useState<FuelFilter>(NO_FILTER);
  const [showFilters, setShowFilters] = useState(false);
  // undefined = closed, null = adding, an entry = editing it
  const [editing, setEditing] = useState<FuelEntry | null | undefined>(undefined);
  const [addingVehicle, setAddingVehicle] = useState(false);

  const stationName = useMemo(() => new Map(stations.map((s) => [s.id, s.name])), [stations]);
  const tankOf = useMemo(() => tankByEntryId(tanks), [tanks]);
  const filtered = isFiltered(filter);
  const shown = useMemo(() => filterEntries(entries, filter).slice().reverse(), [entries, filter]); // newest first
  // Only offer stations and fuel types this vehicle has actually used.
  const usedStations = useMemo(() => {
    const ids = new Set(entries.map((e) => e.stationId).filter(Boolean));
    return stations.filter((s) => ids.has(s.id));
  }, [entries, stations]);
  const usedTypes = useMemo(() => fuelTypesUsed(entries), [entries]);

  if (vehicle === undefined) return <Screen title="Fuel">{null}</Screen>; // still loading

  if (vehicle === null) {
    return (
      <Screen title="Fuel">
        <Card>
          <EmptyState
            icon={<IconCar />}
            title="Add your vehicle first"
            message="Fill-ups belong to a vehicle, so the app knows which MPG they count towards."
            action={<Button onClick={() => setAddingVehicle(true)}>Add vehicle</Button>}
          />
        </Card>
        <VehicleSheet open={addingVehicle} onClose={() => setAddingVehicle(false)} />
      </Screen>
    );
  }

  const entryRow = (e: FuelEntry, showBadge: boolean) => {
    const tank = tankOf.get(e.id);
    const parts = [
      `${formatNumber(e.litres, 2)} L`,
      `${formatNumber(e.pricePerLitrePence, 1)}p/L`,
      e.fuelType,
      e.isFull ? 'Full' : 'Partial',
      e.odometerMiles != null ? `${formatNumber(e.odometerMiles)} mi` : e.tripMiles != null ? `trip ${formatNumber(e.tripMiles)} mi` : null,
      e.onReserve ? 'on reserve' : null,
    ];
    return (
      <Row
        key={e.id}
        title={(e.stationId && stationName.get(e.stationId)) || 'Fill-up'}
        subtitle={
          <>
            {formatDateTime(e.dateTime)}
            <br />
            {parts.filter(Boolean).join(' · ')}
          </>
        }
        detail={
          <>
            <span class="amount">{formatPounds(e.totalPence)}</span>
            {showBadge && tank && tank.closing?.id === e.id && <TankBadge tank={tank} />}
          </>
        }
        onClick={() => setEditing(e)}
      />
    );
  };

  const open = summary.inProgress;

  return (
    <Screen
      title="Fuel"
      below={<VehicleSwitcher />}
      action={
        <IconButton label="Add fill-up" onClick={() => setEditing(null)}>
          <IconPlus />
        </IconButton>
      }
    >
      {entries.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IconFuel />}
            title="No fill-ups yet"
            message="Start with a full tank. MPG appears from your second full fill."
            action={<Button onClick={() => setEditing(null)}>Add fill-up</Button>}
          />
        </Card>
      ) : (
        <>
          {open && !filtered && (
            <Card title="Current tank" class="tank-card">
              <div>
                <span class="stat-value">{formatNumber(open.litres, 2)}</span>
                <span class="stat-unit">L added</span>
                <span class="stat-unit">· {formatPounds(open.costPence)}</span>
              </div>
              <p class="stat-note">Partial fills since your last full fill. MPG appears at your next full fill.</p>
            </Card>
          )}

          <div class="filter-bar">
            <Segmented
              label="Show"
              value={filter.fill}
              onChange={(fill) => setFilter({ ...filter, fill })}
              options={[
                { value: 'all', label: 'All' },
                { value: 'full', label: 'Full' },
                { value: 'partial', label: 'Partial' },
              ]}
            />
            <Button variant="plain" onClick={() => setShowFilters(true)}>
              Filter
            </Button>
          </div>
          {filtered && (
            <p class="filter-summary">
              {shown.length} of {entries.length} fill-ups · {describeFilter(filter, stationName)}{' '}
              <button type="button" class="link-btn inline" onClick={() => setFilter(NO_FILTER)}>
                Clear
              </button>
            </p>
          )}

          {filtered ? (
            shown.length === 0 ? (
              <p class="notice">No fill-ups match these filters.</p>
            ) : (
              <div style={{ marginTop: '12px' }}>
                <List>{shown.map((e) => entryRow(e, true))}</List>
              </div>
            )
          ) : (
            // Unfiltered: grouped by tank, newest first, so you can see which fills made up each MPG.
            tanks
              .slice()
              .reverse()
              .map((t) => (
                <section key={t.id} class="tank-group">
                  <h2 class="section-label tank-heading">
                    <span>{tankHeading(t)}</span>
                    {t.status !== 'in-progress' && <TankBadge tank={t} />}
                  </h2>
                  <List>{t.entries.slice().reverse().map((e) => entryRow(e, false))}</List>
                  {t.warnings.length > 0 && t.status !== 'baseline' && t.status !== 'in-progress' && (
                    <SectionFooter>{t.warnings.join(' ')}</SectionFooter>
                  )}
                </section>
              ))
          )}
          {!filtered && (
            <SectionFooter>Each tank runs from one full fill to the next. Its MPG includes the partial fills in between.</SectionFooter>
          )}
        </>
      )}

      <FuelEntrySheet
        open={editing !== undefined}
        entry={editing ?? undefined}
        onClose={() => setEditing(undefined)}
        vehicle={vehicle}
        entries={entries}
        stations={stations}
      />
      <FilterSheet
        open={showFilters}
        onClose={() => setShowFilters(false)}
        filter={filter}
        onChange={setFilter}
        stations={usedStations}
        fuelTypes={usedTypes}
      />
    </Screen>
  );
}
