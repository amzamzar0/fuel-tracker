import { Row } from '../../ui/List';
import { IconBell } from '../../app/icons';
import { CATEGORIES } from '../../domain/categories';
import type { ReminderStatus } from '../../domain/reminders';
import type { Reminder, Vehicle } from '../../domain/types';
import { vehicleColour, vehicleName } from '../../domain/vehicles';
import { formatDate } from '../../domain/units';

const BADGE: Record<ReminderStatus['state'], { cls: string; text: string } | null> = {
  overdue: { cls: 'badge danger', text: 'Overdue' },
  'due-soon': { cls: 'badge warn', text: 'Due soon' },
  upcoming: null,
  done: { cls: 'badge muted', text: 'Done' },
};

/** Pass `vehicle` to label which car the reminder is for (used when you have more than one). */
export function ReminderRow(props: { reminder: Reminder; status: ReminderStatus; vehicle?: Vehicle; onClick: () => void }) {
  const { reminder: r, status: s } = props;
  const badge = BADGE[s.state];
  return (
    <Row
      icon={<IconBell />}
      iconColor={CATEGORIES[r.category].colour}
      title={r.title}
      subtitle={
        <>
          {props.vehicle && (
            <>
              <span class="vehicle-dot" style={{ background: vehicleColour(props.vehicle) }} />
              {vehicleName(props.vehicle)} ·{' '}
            </>
          )}
          {[r.dueDate && formatDate(r.dueDate), s.summary].filter(Boolean).join(' · ')}
        </>
      }
      detail={badge && <span class={badge.cls}>{badge.text}</span>}
      onClick={props.onClick}
    />
  );
}
