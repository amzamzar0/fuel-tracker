import { useMemo, useState } from 'preact/hooks';
import { Card } from '../../ui/Card';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { Segmented } from '../../ui/Field';
import { useAllVehicleData } from '../../data/hooks';
import { bestOf, compareVehicles, type VehicleComparison } from '../../domain/compare';
import { addMonths, todayIso } from '../../domain/reminders';
import { formatMpg, formatNumber, formatPounds } from '../../domain/units';
import { vehicleName } from '../../domain/vehicles';
import { VehicleAvatar } from '../vehicles/VehicleAvatar';

type Period = 'all' | '12m';

interface Metric {
  label: string;
  value: (r: VehicleComparison) => number | null;
  show: (n: number) => string;
  /** Which direction wins. Leave out for figures that aren't "better" either way (e.g. miles). */
  higherIsBetter?: boolean;
}

const METRICS: Metric[] = [
  { label: 'Average MPG', value: (r) => r.averageMpg, show: formatMpg, higherIsBetter: true },
  { label: 'Fuel cost per mile', value: (r) => r.fuelPencePerMile, show: (n) => `${formatNumber(n, 1)}p`, higherIsBetter: false },
  { label: 'Running cost per mile', value: (r) => r.runningPencePerMile, show: (n) => `${formatNumber(n, 1)}p`, higherIsBetter: false },
  { label: 'Average price paid', value: (r) => r.averagePricePence, show: (n) => `${formatNumber(n, 1)}p/L`, higherIsBetter: false },
  { label: 'Fuel spend', value: (r) => r.fuelSpendPence, show: formatPounds },
  { label: 'Maintenance', value: (r) => r.maintenancePence, show: formatPounds },
  { label: 'Miles tracked', value: (r) => r.miles, show: (n) => `${formatNumber(n)} mi` },
  { label: 'Fill-ups', value: (r) => r.fillUps, show: (n) => formatNumber(n) },
];

/** Every vehicle side by side, best figure in each row highlighted. */
export function CompareView() {
  const data = useAllVehicleData();
  const [period, setPeriod] = useState<Period>('all');
  const rows = useMemo(() => {
    const today = todayIso();
    return compareVehicles(data.vehicles, data.entries, data.records, period === '12m' ? { from: addMonths(today, -12), to: today } : {});
  }, [data, period]);

  return (
    <>
      <Segmented
        label="Period"
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'all', label: 'All time' },
          { value: '12m', label: 'Last 12 months' },
        ]}
      />
      <SectionLabel>Side by side</SectionLabel>
      <Card>
        <div class="compare-scroll">
          <table class="compare-table">
            <thead>
              <tr>
                <th />
                {data.vehicles.map((v) => (
                  <th key={v.id} scope="col">
                    <span class="compare-head">
                      <VehicleAvatar vehicle={v} size={28} />
                      {vehicleName(v)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {METRICS.map((m) => {
                const best = m.higherIsBetter === undefined ? null : bestOf(rows, m.value, m.higherIsBetter);
                return (
                  <tr key={m.label}>
                    <td>{m.label}</td>
                    {rows.map((r) => {
                      const v = m.value(r);
                      return (
                        <td key={r.vehicleId} class={best === r.vehicleId ? 'best' : undefined}>
                          {v == null ? '–' : m.show(v)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <SectionFooter>
        Green marks the best figure. MPG and fuel cost per mile use confirmed full-to-full tanks only. Running cost per mile adds maintenance and other
        costs to fuel. A dash means there isn't enough data yet.
      </SectionFooter>
    </>
  );
}
