import { useEffect, useMemo, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { List, Row } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { SelectField } from '../../ui/Field';
import { IconDownload } from '../../app/icons';
import { taxYearOf, taxYearsFor, taxYearRange } from '../../domain/csv';
import { formatDate } from '../../domain/units';
import { todayIso } from '../../domain/reminders';
import { db } from '../../data/db';
import { useLive } from '../../data/useLive';
import { useProfiles } from '../../data/hooks';
import { exportCsv, type CsvKind } from '../../data/backupService';
import { exportAccountantPack, exportXlsx, loadExportOptions, saveExportOptions } from '../../data/financeExport';
import type { ExportOptions } from '../../domain/pack';
import { SwitchField } from '../../ui/Field';
import { IconArchive } from '../../app/icons';

/** Spreadsheet exports, filtered by person and UK tax year. */
/** initial* preselect a person and tax year, e.g. when opened from the Receipts screen. */
export function ExportSheet(props: { open: boolean; onClose: () => void; initialProfileId?: string; initialTaxYear?: string }) {
  const profiles = useProfiles();
  const [profileId, setProfileId] = useState('');
  const [taxYear, setTaxYear] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [opts, setOpts] = useState<ExportOptions>(loadExportOptions);
  const setOpt = (k: keyof ExportOptions, v: boolean) => {
    const next = { ...opts, [k]: v };
    setOpts(next);
    saveExportOptions(next);
  };
  const nothingChosen = !opts.fuel && !opts.costs && !opts.income && !opts.trips;

  // Offer the current tax year plus every year that has records.
  const dates = useLive(
    async () => [
      ...(await db.fuelEntries.toArray()).filter((e) => !e.deletedAt).map((e) => e.dateTime),
      ...(await db.maintenanceRecords.toArray()).filter((r) => !r.deletedAt).map((r) => r.date),
      ...(await db.incomes.toArray()).filter((i) => !i.deletedAt).map((i) => i.date),
    ],
    [],
    [] as string[],
  );
  const years = useMemo(() => [...new Set([taxYearOf(todayIso()), ...taxYearsFor(dates)])].sort().reverse(), [dates]);

  useEffect(() => {
    if (!props.open) return;
    setMessage('');
    if (props.initialProfileId !== undefined) setProfileId(props.initialProfileId);
    if (props.initialTaxYear !== undefined) setTaxYear(props.initialTaxYear);
  }, [props.open]);

  const run = async (kind: CsvKind) => {
    const rows = await exportCsv(kind, { profileId: profileId || undefined, taxYear: taxYear || undefined });
    setMessage(rows ? `Exported ${rows} row${rows === 1 ? '' : 's'}.` : 'Nothing matched, so the file only has headings.');
  };

  const filter = () => ({ profileId: profileId || undefined, taxYear: taxYear || undefined });
  const runExcel = async () => {
    if (busy || nothingChosen) return;
    setBusy(true);
    try {
      const rows = await exportXlsx(filter(), opts);
      setMessage(rows ? `Exported ${rows} row${rows === 1 ? '' : 's'} to Excel.` : 'Nothing matched, so the workbook is empty.');
    } finally {
      setBusy(false);
    }
  };
  const runPack = async () => {
    if (busy || nothingChosen) return;
    setBusy(true);
    setMessage('Making the pack…');
    try {
      const r = await exportAccountantPack(filter(), opts);
      setMessage(`Accountant pack made: ${r.rows} payment${r.rows === 1 ? '' : 's'} and ${r.photos} receipt photo${r.photos === 1 ? '' : 's'}.`);
    } catch {
      setMessage("The pack couldn't be made. Try again, or turn off receipt photos to make it smaller.");
    } finally {
      setBusy(false);
    }
  };

  const range = taxYear ? taxYearRange(taxYear) : null;

  return (
    <Sheet title="Export Spreadsheets" open={props.open} onClose={props.onClose} actionLabel="Done" onAction={props.onClose}>
      <SectionLabel>Include</SectionLabel>
      <List>
        {profiles.length > 1 && (
          <SelectField
            label="Person"
            value={profileId}
            onChange={setProfileId}
            options={[{ value: '', label: 'Everyone' }, ...profiles.map((p) => ({ value: p.id, label: p.name }))]}
          />
        )}
        <SelectField
          label="Tax year"
          value={taxYear}
          onChange={setTaxYear}
          options={[{ value: '', label: 'All time' }, ...years.map((y) => ({ value: y, label: y.replace('-', '–') }))]}
        />
      </List>
      <SectionFooter>{range ? `${formatDate(range.from)} to ${formatDate(range.to)}. UK tax years run from 6 April to 5 April.` : 'Every record you have.'}</SectionFooter>

      <SectionLabel>What to include</SectionLabel>
      <List>
        <SwitchField label="Receipts and costs" checked={opts.costs} onChange={(v) => setOpt('costs', v)} />
        <SwitchField label="Fill-ups from the Fuel tab" checked={opts.fuel} onChange={(v) => setOpt('fuel', v)} />
        <SwitchField label="Income" checked={opts.income} onChange={(v) => setOpt('income', v)} />
        <SwitchField label="Business mileage" checked={opts.trips} onChange={(v) => setOpt('trips', v)} />
        <SwitchField label="A sheet for each month" checked={opts.monthSheets} onChange={(v) => setOpt('monthSheets', v)} />
        <SwitchField label="Receipt photos (pack only)" checked={opts.photos} onChange={(v) => setOpt('photos', v)} />
      </List>
      <SectionFooter>{nothingChosen ? 'Choose at least one kind of record.' : 'Used for the Excel workbook and the accountant pack. Remembered for next time.'}</SectionFooter>

      <SectionLabel>For your accountant</SectionLabel>
      <List>
        <Row title="Accountant pack (.zip)" subtitle="Excel workbook plus every receipt photo, named by date" icon={<IconArchive />} iconColor="#af52de" onClick={runPack} />
        <Row title="Excel workbook (.xlsx)" subtitle="Summary, payments by date, income and mileage" icon={<IconDownload />} iconColor="#1d6f42" onClick={runExcel} />
      </List>
      <SectionFooter>Opens in Excel, Numbers and Google Sheets. Save the pack to Files, or send it by email or AirDrop.</SectionFooter>

      <SectionLabel>CSV files</SectionLabel>
      <List>
        <Row title="All expenses" subtitle="Fuel and other costs, one row per payment" icon={<IconDownload />} iconColor="#34c759" onClick={() => run('all')} />
        <Row title="Fill-ups" subtitle="Every fill-up with litres, price and mileage" icon={<IconDownload />} iconColor="#007aff" onClick={() => run('fuel')} />
        <Row title="Receipts and costs" subtitle="Each receipt with business % and photo yes/no" icon={<IconDownload />} iconColor="#ff9500" onClick={() => run('costs')} />
        <Row title="Tax summary" subtitle="Totals and business amounts by category" icon={<IconDownload />} iconColor="#af52de" onClick={() => run('tax')} />
        <Row title="Business mileage log" subtitle="Every business trip" icon={<IconDownload />} iconColor="#5ac8fa" onClick={() => run('trips')} />
        <Row title="Income" subtitle="Every payment received" icon={<IconDownload />} iconColor="#34c759" onClick={() => run('income')} />
      </List>
      <SectionFooter>CSV files open in Excel, Numbers and Google Sheets.</SectionFooter>
      {message && <p class="notice">{message}</p>}
    </Sheet>
  );
}
