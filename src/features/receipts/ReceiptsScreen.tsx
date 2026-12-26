import { useMemo, useState } from 'preact/hooks';
import { Screen, SectionFooter, SectionLabel } from '../../ui/Screen';
import { Card, Stat } from '../../ui/Card';
import { List, Row } from '../../ui/List';
import { SelectField } from '../../ui/Field';
import { Button, IconButton } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { IconCamera, IconPlus, IconPound, IconReceipt, IconRoute } from '../../app/icons';
import { CATEGORIES } from '../../domain/categories';
import { taxYearOf, taxYearRange, taxYearsFor } from '../../domain/csv';
import { todayIso } from '../../domain/reminders';
import { recordBusinessPercent, taxSummary } from '../../domain/tax';
import { formatDate, formatNumber, formatPounds } from '../../domain/units';
import { vehicleName } from '../../domain/vehicles';
import type { Income, MaintenanceRecord, Profile, Trip } from '../../domain/types';
import { updateVehicle } from '../../data/repositories/vehicles';
import { ExportSheet } from '../settings/ExportSheet';
import { loadPersonPref, loadRegion, savePersonPref, saveRegion, useReceiptsData } from './useReceipts';
import { IncomeSheet } from './IncomeSheet';
import { incomeSummary, TAX_RATES_YEAR, type TaxRegion } from '../../domain/income';
import { ReceiptSheet } from './ReceiptSheet';
import { TripSheet } from './TripSheet';
import { PersonSheet } from './PersonSheet';
import { BackupNudge } from '../settings/BackupNudge';
import { useLayout } from '../../app/layout';
import { visibleTabs } from '../../domain/layout';

/**
 * Receipts and tax: one person's receipts, business trips and tax-year totals.
 * Built for self-employed "actual costs" claims: each cost counts at its business share.
 */
export function ReceiptsScreen() {
  const data = useReceiptsData();
  const [personId, setPersonId] = useState(loadPersonPref);
  const [taxYear, setTaxYear] = useState(() => taxYearOf(todayIso()));
  // undefined = closed, null = adding, a record = editing it.
  const [editingReceipt, setEditingReceipt] = useState<MaintenanceRecord | null | undefined>(undefined);
  const [editingTrip, setEditingTrip] = useState<Trip | null | undefined>(undefined);
  const [editingPerson, setEditingPerson] = useState<Profile | null | undefined>(undefined);
  const [exporting, setExporting] = useState(false);
  const [editingIncome, setEditingIncome] = useState<Income | null | undefined>(undefined);
  const [region, setRegion] = useState<TaxRegion>(loadRegion);
  const [showAll, setShowAll] = useState(false);

  const person = data.people.find((p) => p.id === personId) ?? data.people[0];
  const pid = person?.id ?? 'me';
  const vehiclesById = useMemo(() => new Map(data.vehicles.map((v) => [v.id, v])), [data.vehicles]);
  const ownerOf = (r: MaintenanceRecord) => r.profileId ?? (r.vehicleId ? vehiclesById.get(r.vehicleId)?.profileId : undefined) ?? 'me';

  const years = useMemo(
    () => [...new Set([taxYearOf(todayIso()), ...taxYearsFor([...data.records.map((r) => r.date), ...data.entries.map((e) => e.dateTime), ...data.trips.map((t) => t.date), ...data.incomes.map((i) => i.date)])])].sort().reverse(),
    [data],
  );
  const range = taxYearRange(taxYear);
  const inYear = (d: string) => d >= range.from && d <= range.to;

  const summary = useMemo(
    () => taxSummary({ profileId: pid, taxYear, vehicles: data.vehicles, records: data.records, entries: data.entries, trips: data.trips }),
    [pid, taxYear, data],
  );
  const receipts = data.records.filter((r) => ownerOf(r) === pid && inYear(r.date)).sort((a, b) => b.date.localeCompare(a.date));
  const trips = data.trips.filter((t) => t.profileId === pid && inYear(t.date));
  const incomes = data.incomes.filter((i) => i.profileId === pid && inYear(i.date));
  const money = incomeSummary({ incomes: data.incomes, profileId: pid, taxYear, businessCostsPence: summary.businessPence, region });
  const shown = showAll ? receipts : receipts.slice(0, 15);

  const choosePerson = (id: string) => {
    setPersonId(id);
    savePersonPref(id);
  };

  const tabs = visibleTabs(useLayout());
  if (data.loading) return <Screen title="Receipts">{null}</Screen>;

  return (
    <Screen
      title="Receipts"
      below={
        <div class="chip-row person-chips">
          {data.people.map((p) => (
            <button
              key={p.id}
              type="button"
              class={p.id === pid ? 'chip selected' : 'chip'}
              onClick={() => (p.id === pid ? setEditingPerson(p) : choosePerson(p.id))}
              aria-pressed={p.id === pid}
            >
              {p.name}
            </button>
          ))}
          <button type="button" class="chip" onClick={() => setEditingPerson(null)}>
            + Person
          </button>
        </div>
      }
      action={
        <IconButton label="Add receipt" onClick={() => setEditingReceipt(null)}>
          <IconPlus />
        </IconButton>
      }
    >
      {/* The backup reminder normally sits on the Dashboard; show it here when the Dashboard tab is hidden. */}
      {!tabs.includes('dashboard') && <BackupNudge hasData={data.records.length > 0 || data.trips.length > 0} />}
      <List>
        <SelectField label="Tax year" value={taxYear} onChange={setTaxYear} options={years.map((y) => ({ value: y, label: y.replace('-', '–') }))} />
      </List>
      <SectionFooter>
        {formatDate(range.from)} to {formatDate(range.to)}. Tap {person?.name ?? 'a person'} again to rename them.
      </SectionFooter>

      <div class="stat-grid">
        <Stat featured label="Business costs" value={formatPounds(summary.businessPence)} note={`Business share of ${formatPounds(summary.totalPence)} paid`} />
        <Stat label="Receipts" value={formatNumber(summary.receipts)} note={`${receipts.filter((r) => data.photoIds.has(r.id)).length} with photos`} />
        <Stat label="Business miles" value={formatNumber(summary.businessMiles)} unit="mi" note={`${summary.trips} trip${summary.trips === 1 ? '' : 's'} logged`} />
      </div>

      <div class="section-head">
        <SectionLabel>Income and profit</SectionLabel>
        <Button variant="plain" onClick={() => setEditingIncome(null)}>
          Add
        </Button>
      </div>
      {incomes.length === 0 ? (
        <SectionFooter>Add money you're paid to see profit and roughly how much to put aside for tax.</SectionFooter>
      ) : (
        <>
          <div class="stat-grid">
            <Stat label="Income" value={formatPounds(money.incomePence)} note={`${money.count} payment${money.count === 1 ? '' : 's'}`} />
            <Stat label={money.profitPence < 0 ? 'Loss' : 'Profit'} value={formatPounds(Math.abs(money.profitPence))} note="Income minus business costs" />
            <Stat
              featured
              label="Put aside for tax (rough)"
              value={formatPounds(money.tax.totalPence)}
              note={`Income Tax ${formatPounds(money.tax.incomeTaxPence)} + Class 4 NI ${formatPounds(money.tax.nationalInsurancePence)}`}
            />
          </div>
          <List>
            <SelectField
              label="Tax rates"
              value={region}
              onChange={(r) => {
                setRegion(r);
                saveRegion(r);
              }}
              options={[
                { value: 'uk', label: 'England, Wales, NI' },
                { value: 'scotland', label: 'Scotland' },
              ]}
            />
          </List>
          <SectionFooter>
            A guide for saving, using {TAX_RATES_YEAR.replace('-', '–')} rates and assuming this is {person?.name === 'Me' ? 'your' : `${person?.name ?? 'their'}'s`} only income.
            Payments on account and other income can change the real bill.
          </SectionFooter>
          <List>
            {incomes.slice(0, 20).map((i) => (
              <Row
                key={i.id}
                icon={<IconPound />}
                iconColor="#34c759"
                title={i.source || 'Income'}
                subtitle={[formatDate(i.date), i.description].filter(Boolean).join(' · ')}
                detail={<span class="amount">{formatPounds(i.amountPence)}</span>}
                onClick={() => setEditingIncome(i)}
              />
            ))}
          </List>
        </>
      )}

      {summary.categories.length > 0 && (
        <>
          <SectionLabel>By category</SectionLabel>
          <Card>
            <table class="compare-table tax-table">
              <thead>
                <tr>
                  <th />
                  <th scope="col">Paid</th>
                  <th scope="col">Business</th>
                </tr>
              </thead>
              <tbody>
                {summary.categories.map((c) => (
                  <tr key={c.key}>
                    <td>
                      {c.label} <span class="muted">({c.count})</span>
                    </td>
                    <td>{formatPounds(c.totalPence)}</td>
                    <td>{formatPounds(c.businessPence)}</td>
                  </tr>
                ))}
                <tr class="total">
                  <td>Total</td>
                  <td>{formatPounds(summary.totalPence)}</td>
                  <td>{formatPounds(summary.businessPence)}</td>
                </tr>
              </tbody>
            </table>
          </Card>
          <SectionFooter>Fill-ups logged on the Fuel tab for {person?.name}'s vehicles are included as "Fuel (fill-ups)".</SectionFooter>
        </>
      )}

      {summary.vehicles.length > 0 && (
        <>
          <SectionLabel>Vehicle business use</SectionLabel>
          <List>
            {summary.vehicles.map((u) => {
              const v = vehiclesById.get(u.vehicleId)!;
              const canApply = u.suggestedPercent != null && u.suggestedPercent !== u.currentPercent;
              return (
                <Row
                  key={u.vehicleId}
                  title={`${vehicleName(v)}: ${u.currentPercent}% business`}
                  subtitle={
                    u.miles != null
                      ? `${formatNumber(u.miles)} mi driven this tax year · ${formatNumber(u.businessMiles)} mi logged as business` +
                        (u.suggestedPercent != null ? ` · log suggests ${u.suggestedPercent}%` : '')
                      : 'Needs two odometer readings this tax year to compare with your log'
                  }
                  trailing={
                    canApply && (
                      <Button variant="plain" onClick={() => updateVehicle(v.id, { ...v, businessPercent: u.suggestedPercent! })}>
                        Use {u.suggestedPercent}%
                      </Button>
                    )
                  }
                />
              );
            })}
          </List>
          <SectionFooter>Change a vehicle's business use when editing it on the Vehicle tab. Its fuel and running costs count at that percentage.</SectionFooter>
        </>
      )}

      <div class="section-head">
        <SectionLabel>Receipts</SectionLabel>
        <Button variant="plain" onClick={() => setEditingReceipt(null)}>
          Add
        </Button>
      </div>
      {receipts.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IconReceipt />}
            title="No receipts this tax year"
            message={`Add ${person?.name === 'Me' ? 'your' : `${person?.name}'s`} receipts for fuel, parking, parts and repairs. Snap a photo so you have proof.`}
            action={<Button onClick={() => setEditingReceipt(null)}>Add receipt</Button>}
          />
        </Card>
      ) : (
        <>
          <List>
            {shown.map((r) => {
              const pct = recordBusinessPercent(r, vehiclesById);
              return (
                <Row
                  key={r.id}
                  icon={data.photoIds.has(r.id) ? <IconCamera /> : <IconReceipt />}
                  iconColor={CATEGORIES[r.category]?.colour}
                  title={r.title}
                  subtitle={[formatDate(r.date), CATEGORIES[r.category]?.label, r.provider !== r.title && r.provider, pct < 100 && `${pct}% business`].filter(Boolean).join(' · ')}
                  detail={r.costPence != null ? <span class="amount">{formatPounds(r.costPence)}</span> : undefined}
                  onClick={() => setEditingReceipt(r)}
                />
              );
            })}
          </List>
          {receipts.length > 15 && (
            <button type="button" class="link-btn" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `Show all ${receipts.length} receipts`}
            </button>
          )}
        </>
      )}

      <div class="section-head">
        <SectionLabel>Business trips</SectionLabel>
        <Button variant="plain" onClick={() => setEditingTrip(null)}>
          Add
        </Button>
      </div>
      {trips.length === 0 ? (
        <SectionFooter>Log business journeys to back up the business-use percentage of a vehicle.</SectionFooter>
      ) : (
        <List>
          {trips.slice(0, 20).map((t) => (
            <Row
              key={t.id}
              icon={<IconRoute />}
              iconColor="#5ac8fa"
              title={t.purpose}
              subtitle={[formatDate(t.date), t.from && t.to ? `${t.from} to ${t.to}` : t.from || t.to, t.vehicleId && vehiclesById.get(t.vehicleId) && vehicleName(vehiclesById.get(t.vehicleId)!)].filter(Boolean).join(' · ')}
              detail={<span class="amount">{formatNumber(t.miles, 1)} mi</span>}
              onClick={() => setEditingTrip(t)}
            />
          ))}
        </List>
      )}

      <div class="sheet-actions">
        <Button variant="secondary" block onClick={() => setExporting(true)}>
          Export spreadsheets for {taxYear.replace('-', '–')}
        </Button>
      </div>
      <SectionFooter>
        A record-keeping aid, not tax advice. HMRC asks self-employed people to keep records for at least 5 years after the 31 January deadline for that tax
        year, so keep backups.
      </SectionFooter>

      <ReceiptSheet
        open={editingReceipt !== undefined}
        record={editingReceipt ?? undefined}
        people={data.people}
        vehicles={data.vehicles}
        profileId={pid}
        onClose={() => setEditingReceipt(undefined)}
      />
      <IncomeSheet open={editingIncome !== undefined} income={editingIncome ?? undefined} profileId={pid} onClose={() => setEditingIncome(undefined)} />
      <TripSheet open={editingTrip !== undefined} trip={editingTrip ?? undefined} profileId={pid} vehicles={data.vehicles} onClose={() => setEditingTrip(undefined)} />
      <PersonSheet
        open={editingPerson !== undefined}
        person={editingPerson ?? undefined}
        onClose={(createdId) => {
          setEditingPerson(undefined);
          if (createdId) choosePerson(createdId);
        }}
      />
      <ExportSheet open={exporting} onClose={() => setExporting(false)} initialProfileId={pid} initialTaxYear={taxYear} />
    </Screen>
  );
}
