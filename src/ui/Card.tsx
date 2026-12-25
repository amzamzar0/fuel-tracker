import type { ComponentChildren } from 'preact';

export function Card(props: { title?: string; class?: string; children: ComponentChildren }) {
  return (
    <section class={`card ${props.class ?? ''}`}>
      {props.title && <h3 class="card-title">{props.title}</h3>}
      {props.children}
    </section>
  );
}

/**
 * One statistic: a label, a big number and a unit.
 * Pass value={null} when there is no data yet: it shows a dash, never a made-up number.
 */
export function Stat(props: {
  label: string;
  value: string | null;
  unit?: string;
  note?: string;
  badge?: string;
  featured?: boolean;
  /** Spans the full row without the extra-large number. */
  wide?: boolean;
}) {
  return (
    <Card title={props.label} class={`stat ${props.featured ? 'featured' : ''} ${props.wide ? 'wide' : ''}`}>
      <div>
        <span class="stat-value">{props.value ?? '–'}</span>
        {props.unit && props.value !== null && <span class="stat-unit">{props.unit}</span>}
        {props.badge && <> <span class="badge">{props.badge}</span></>}
      </div>
      {props.note && <p class="stat-note">{props.note}</p>}
    </Card>
  );
}
