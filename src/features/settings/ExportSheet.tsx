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
import { exportCsv, exportXlsx, type CsvKind } from '../../data/backupService';

/** Spreadsheet exports, filtered by person and UK tax year. */
/** initial* preselect a person and tax year, e.g. when opened from the Receipts screen. */
export function ExportSheet(props: { open: boolean; onClose: () => void; initialProfileId?: string; initialTaxYear?: string }) {
  const profiles = useProfiles();
  const [profileId, setProfileId] = useState('');
  const [taxYear, setTaxYear] = useState('');
  const [message, setMessage] = useState('');

  // Offer the current tax year plus every year that has records.
  const dates = useLive(
    async () => [
      ...(await db.fuelEntries.toArray()).filter((e) => !e.deletedAt).map((e) => e.dateTime),
      ...(await db.maintenanceRecords.toArray()).filter((r) => !r.deletedAt).map((r) => r.date),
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

  const runExcel = async () => {
    const rows = await exportXlsx({ profileId: profileId || undefined, taxYear: taxYear || undefined });
    setMessage(rows ? `Exported ${rows} payment${rows === 1 ? '' : 's'} to Excel.` : 'Nothing matched, so the workbook is empty.');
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

      <SectionLabel>Excel</SectionLabel>
      <List>
        <Row title="Expenses workbook (.xlsx)" subtitle="By date, with totals and a sheet for each month" icon={<IconDownload />} iconColor="#1d6f42" onClick={runExcel} />
      </List>
      <SectionFooter>Opens in Excel, Numbers and Google Sheets. Includes fuel and receipts, with business amounts.</SectionFooter>

      <SectionLabel>CSV files</SectionLabel>
      <List>
        <Row title="All expenses" subtitle="Fuel and other costs, one row per payment" icon={<IconDownload />} iconColor="#34c759" onClick={() => run('all')} />
        <Row title="Fill-ups" subtitle="Every fill-up with litres, price and mileage" icon={<IconDownload />} iconColor="#007aff" onClick={() => run('fuel')} />
        <Row title="Receipts and costs" subtitle="Each receipt with business % and photo yes/no" icon={<IconDownload />} iconColor="#ff9500" onClick={() => run('costs')} />
        <Row title="Tax summary" subtitle="Totals and business amounts by category" icon={<IconDownload />} iconColor="#af52de" onClick={() => run('tax')} />
        <Row title="Business mileage log" subtitle="Every business trip" icon={<IconDownload />} iconColor="#5ac8fa" onClick={() => run('trips')} />
      </List>
      <SectionFooter>CSV files open in Excel, Numbers and Google Sheets.</SectionFooter>
      {message && <p class="notice">{message}</p>}
    </Sheet>
  );
}
