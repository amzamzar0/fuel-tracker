import { useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Screen, SectionLabel } from '../../ui/Screen';
import { Card, Stat } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { List, Row } from '../../ui/List';
import { Segmented } from '../../ui/Field';
import { ChartView, type Series } from '../../ui/ChartView';
import { IconStats } from '../../app/icons';
import { useActiveVehicle, useFuelData, useStations, useVehicles } from '../../data/hooks';
import { VehicleSwitcher } from '../vehicles/VehicleSwitcher';
import { CompareView } from './CompareView';
import {
  bestAndWorst,
  costPerMileSeries,
  economyByCondition,
  economyByFuelType,
  fuelTypesUsed,
  mixedFuelTankCount,
  monthlySpend,
  mpgSeries,
  priceSeries,
  stationPrices,
  MIN_MILES_FOR_RANKING,
} from '../../domain/stats';
import { formatDate, formatMpg, formatNumber, formatPounds } from '../../domain/units';

/** Charts need at least this many points before they say anything useful. */
const MIN_POINTS = 3;

const CONDITION_LABELS: Record<string, string> = { motorway: 'Motorway', 'a-road': 'A-road', town: 'Town', mixed: 'Mixed' };

function shortDate(dateTime: string): string {
  return new Date(dateTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function monthLabel(month: string): string {
  return new Date(`${month}-01T12:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** A chart card that shows a short message instead of a chart when there isn't enough data. */
function ChartCard(props: { title: string; note: string; enough: boolean; waiting: string; children: ComponentChildren }) {
  return (
    <Card title={props.title}>
      {props.enough ? props.children : <div class="chart-placeholder">{props.waiting}</div>}
      <p class="stat-note">{props.note}</p>
    </Card>
  );
}

export function StatsScreen() {
  const vehicle = useActiveVehicle();
  const vehicles = useVehicles();
  const [view, setView] = useState<'vehicle' | 'compare'>('vehicle');
  const { entries, tanks } = useFuelData(vehicle);
  const stations = useStations();
  const stationName = useMemo(() => new Map(stations.map((s) => [s.id, s.name])), [stations]);

  const s = useMemo(() => {
    const mpg = mpgSeries(tanks);
    const cpm = costPerMileSeries(tanks);
    const months = monthlySpend(entries);
    const prices = priceSeries(entries);
    const priceDates = [...new Set(Object.values(prices).flatMap((pts) => pts.map((p) => p.dateTime)))].sort();
    return {
      mpg,
      cpm,
      months,
      prices,
      priceDates,
      priceCount: Object.values(prices).reduce((a, p) => a + p.length, 0),
      conditions: economyByCondition(tanks),
      fuelTypes: economyByFuelType(tanks),
      mixed: mixedFuelTankCount(tanks),
      typesUsed: fuelTypesUsed(entries),
      ...bestAndWorst(tanks),
    };
  }, [entries, tanks]);

  const [stationType, setStationType] = useState<string | null>(null);
  const activeType = stationType && s.typesUsed.includes(stationType) ? stationType : s.typesUsed[0];
  const byStation = useMemo(() => (activeType ? stationPrices(entries, activeType) : []), [entries, activeType]);

  // Chart inputs are memoised so charts only redraw when the data really changes.
  const charts = useMemo(() => {
    const priceSeriesList: Series[] = Object.entries(s.prices).map(([type, pts]) => {
      const byDate = new Map(pts.map((p) => [p.dateTime, p.value]));
      return { label: type, data: s.priceDates.map((d) => byDate.get(d) ?? null) };
    });
    return {
      mpg: { labels: s.mpg.map((p) => shortDate(p.dateTime)), series: [{ label: 'Tank MPG', data: s.mpg.map((p) => p.value) }] },
      spend: { labels: s.months.map((m) => monthLabel(m.month)), series: [{ label: 'Fuel spend', data: s.months.map((m) => m.pence / 100) }] },
      price: { labels: s.priceDates.map(shortDate), series: priceSeriesList },
      cpm: { labels: s.cpm.map((p) => shortDate(p.dateTime)), series: [{ label: 'Cost per mile', data: s.cpm.map((p) => p.value), color: '#ff9500' }] },
      conditions: {
        labels: s.conditions.map((g) => CONDITION_LABELS[g.key] ?? g.key),
        series: [{ label: 'MPG', data: s.conditions.map((g) => g.mpg), color: '#34c759' }],
      },
      fuelTypes: {
        labels: s.fuelTypes.map((g) => g.key),
        series: [{ label: 'MPG', data: s.fuelTypes.map((g) => g.mpg), color: '#af52de' }],
      },
      stations: {
        labels: byStation.map((p) => stationName.get(p.stationId) ?? 'Unknown'),
        // Bars show the extra cost over the cheapest station, starting from zero, so bar lengths are honest.
        series: [{ label: 'Above cheapest', data: byStation.map((p) => p.averagePence - byStation[0].averagePence) }],
      },
    };
  }, [s, byStation, stationName]);

  if (vehicle === undefined) return <Screen title="Statistics">{null}</Screen>;

  // With two or more vehicles, a switch at the top shows them side by side.
  const viewToggle = vehicles.length > 1 && (
    <div style={{ marginBottom: '16px' }}>
      <Segmented
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: 'vehicle', label: 'This vehicle' },
          { value: 'compare', label: 'Compare vehicles' },
        ]}
      />
    </div>
  );

  if (vehicles.length > 1 && view === 'compare') {
    return (
      <Screen title="Statistics">
        {viewToggle}
        <CompareView />
      </Screen>
    );
  }

  if (!vehicle || entries.length === 0) {
    return (
      <Screen title="Statistics" below={vehicle && <VehicleSwitcher />}>
        {viewToggle}
        <Card>
          <EmptyState icon={<IconStats />} title="No data yet" message="Charts appear here as you log fill-ups. Everything is worked out from what you record." />
        </Card>
      </Screen>
    );
  }

  const tankWord = (n: number) => plural(n, 'tank');

  return (
    <Screen title="Statistics" below={<VehicleSwitcher />}>
      {viewToggle}
      <div class="stat-grid">
        <Stat
          label="Best tank"
          value={s.best ? formatMpg(s.best.mpg!) : null}
          unit="mpg"
          note={s.best ? `${formatDate(s.best.endDateTime!)} · ${formatNumber(s.best.miles!)} mi` : `Needs a tank of ${MIN_MILES_FOR_RANKING}+ miles`}
        />
        <Stat
          label="Worst tank"
          value={s.worst ? formatMpg(s.worst.mpg!) : null}
          unit="mpg"
          note={s.worst ? `${formatDate(s.worst.endDateTime!)} · ${formatNumber(s.worst.miles!)} mi` : 'Needs two tanks to compare'}
        />
      </div>

      <SectionLabel>Economy</SectionLabel>
      <ChartCard title="MPG over time" enough={s.mpg.length >= MIN_POINTS} waiting={`Appears after ${MIN_POINTS} full-to-full tanks (${s.mpg.length} so far)`} note={`UK MPG of each confirmed tank · ${tankWord(s.mpg.length)}`}>
        <ChartView type="line" {...charts.mpg} unit="mpg" />
      </ChartCard>

      <ChartCard
        title="Cost per mile"
        enough={s.cpm.length >= MIN_POINTS}
        waiting={`Appears after ${MIN_POINTS} full-to-full tanks (${s.cpm.length} so far)`}
        note={`Fuel cost per mile of each confirmed tank · ${tankWord(s.cpm.length)}`}
      >
        <ChartView type="line" {...charts.cpm} unit="p" />
      </ChartCard>

      <ChartCard
        title="MPG by driving conditions"
        enough={s.conditions.length >= 1}
        waiting="Set Driving on your fill-ups to compare conditions"
        note={
          s.conditions.length
            ? s.conditions.map((g) => `${CONDITION_LABELS[g.key]}: ${tankWord(g.tanks)}`).join(' · ')
            : 'Uses confirmed tanks where every fill-up had the same condition'
        }
      >
        <ChartView type="bar" {...charts.conditions} unit="mpg" beginAtZero height={160} />
      </ChartCard>

      <ChartCard
        title="E5 vs E10"
        enough={s.fuelTypes.length >= 2}
        waiting="Appears once you have full tanks of two fuel types"
        note={
          (s.fuelTypes.length
            ? s.fuelTypes.map((g) => `${g.key}: ${formatMpg(g.mpg)} mpg, ${formatNumber(g.costPerMilePence, 1)}p/mi, ${tankWord(g.tanks)}`).join(' · ')
            : 'Compares whole tanks of one fuel type') + (s.mixed ? ` · ${plural(s.mixed, 'mixed tank')} left out` : '')
        }
      >
        <ChartView type="bar" {...charts.fuelTypes} unit="mpg" beginAtZero height={140} />
      </ChartCard>

      <SectionLabel>Spending and prices</SectionLabel>
      <ChartCard title="Fuel spend by month" enough={s.months.length >= 1} waiting="" note={`Every purchase, partial fills included · total ${formatPounds(entries.reduce((a, e) => a + e.totalPence, 0))}`}>
        <ChartView type="bar" {...charts.spend} format={(v) => formatPounds(Math.round(v * 100))} beginAtZero />
      </ChartCard>

      <ChartCard
        title="Price per litre"
        enough={s.priceCount >= MIN_POINTS}
        waiting={`Appears after ${MIN_POINTS} fill-ups (${s.priceCount} so far)`}
        note={`Each fill-up, by fuel type · ${plural(s.priceCount, 'fill-up')}`}
      >
        <ChartView type="line" {...charts.price} unit="p/L" spanGaps />
      </ChartCard>

      <SectionLabel>Stations</SectionLabel>
      {s.typesUsed.length > 1 && (
        <div style={{ marginBottom: '12px' }}>
          <Segmented label="Fuel type" value={activeType} onChange={setStationType} options={s.typesUsed.map((t) => ({ value: t, label: t }))} />
        </div>
      )}
      {byStation.length === 0 ? (
        <p class="notice">Add a station name to your fill-ups to compare prices.</p>
      ) : (
        <>
          {byStation.length >= 2 && (
            <Card title={`${activeType}: pence per litre above the cheapest`}>
              <ChartView
                type="bar"
                horizontal
                beginAtZero
                {...charts.stations}
                format={(v) => `+${v.toFixed(1)}p/L`}
                height={Math.max(120, byStation.length * 36)}
              />
              <p class="stat-note">Average prices are weighted by litres, so a small top-up counts less than a full tank.</p>
            </Card>
          )}
          <div style={{ marginTop: '12px' }}>
            <List>
              {byStation.map((p, i) => (
                <Row
                  key={p.stationId}
                  title={
                    <>
                      {stationName.get(p.stationId) ?? 'Unknown'} {i === 0 && byStation.length > 1 && <span class="badge good">Cheapest</span>}
                    </>
                  }
                  subtitle={`${plural(p.visits, 'visit')} · ${formatNumber(p.lowestPence, 1)}–${formatNumber(p.highestPence, 1)}p · last ${formatDate(p.lastVisit)}`}
                  detail={<span class="amount">{formatNumber(p.averagePence, 1)}p/L</span>}
                />
              ))}
            </List>
          </div>
        </>
      )}
    </Screen>
  );
}
