/*
  A thin wrapper around Chart.js.

  Chart.js is loaded only when the first chart appears (the import() below), so the
  Dashboard and Fuel screens stay fast. Only the chart parts we use are registered,
  which keeps the download small.

  Colours come from the CSS variables in tokens.css, so charts follow light and dark mode.
*/
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Chart as ChartType, ChartConfiguration } from 'chart.js';

export interface Series {
  label: string;
  data: (number | null)[];
  color?: string;
}

export const SERIES_COLOURS = ['var(--accent)', '#ff9500', '#34c759', '#af52de', '#ff2d55', '#5ac8fa'];

let chartModule: Promise<typeof import('chart.js')> | null = null;
function loadChartJs() {
  chartModule ??= import('chart.js').then((m) => {
    m.Chart.register(
      m.LineController,
      m.BarController,
      m.LineElement,
      m.PointElement,
      m.BarElement,
      m.CategoryScale,
      m.LinearScale,
      m.Tooltip,
      m.Legend,
      m.Filler,
    );
    return m;
  });
  return chartModule;
}

/** Turns "var(--accent)" into a real colour that the canvas can use. */
function resolveColour(c: string): string {
  const match = /^var\((--[\w-]+)\)$/.exec(c);
  return match ? getComputedStyle(document.documentElement).getPropertyValue(match[1]).trim() || '#007aff' : c;
}

function withAlpha(colour: string, alpha: number): string {
  if (colour.startsWith('#') && colour.length === 7) {
    const a = Math.round(alpha * 255).toString(16).padStart(2, '0');
    return colour + a;
  }
  return colour;
}

export function ChartView(props: {
  type: 'line' | 'bar';
  labels: string[];
  series: Series[];
  /** Shown after numbers in tooltips and on the axis, e.g. "mpg" or "p/L". */
  unit?: string;
  /** Formats a value for tooltips, e.g. pence to pounds. */
  format?: (v: number) => string;
  horizontal?: boolean;
  height?: number;
  beginAtZero?: boolean;
  /** Join points across gaps. Only for series where a gap isn't missing data (e.g. prices of two fuel types). */
  spanGaps?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const chart = useRef<ChartType | null>(null);
  const [themeTick, setThemeTick] = useState(0);

  useEffect(() => {
    const bump = () => setThemeTick((t) => t + 1);
    window.addEventListener('themechange', bump);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener('change', bump);
    return () => {
      window.removeEventListener('themechange', bump);
      mq?.removeEventListener('change', bump);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadChartJs().then(({ Chart }) => {
      if (cancelled || !canvas.current) return;
      const css = getComputedStyle(document.documentElement);
      const text2 = css.getPropertyValue('--text-2').trim();
      const grid = css.getPropertyValue('--separator').trim();
      const font = { family: css.getPropertyValue('--font').trim(), size: 11 };
      const fmt = props.format ?? ((v: number) => `${v.toFixed(1)}${props.unit ? ' ' + props.unit : ''}`);

      const config: ChartConfiguration = {
        type: props.type,
        data: {
          labels: props.labels,
          datasets: props.series.map((s, i) => {
            const colour = resolveColour(s.color ?? SERIES_COLOURS[i % SERIES_COLOURS.length]);
            return {
              label: s.label,
              data: s.data,
              borderColor: colour,
              backgroundColor: props.type === 'bar' ? withAlpha(colour, 0.85) : colour,
              borderWidth: props.type === 'line' ? 2 : 0,
              borderRadius: props.type === 'bar' ? 6 : 0,
              pointRadius: props.labels.length > 40 ? 0 : 3,
              pointHoverRadius: 5,
              tension: 0.25,
              spanGaps: !!props.spanGaps, // by default never draw a line across missing data
              maxBarThickness: 28,
            };
          }),
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          indexAxis: props.horizontal ? 'y' : 'x',
          interaction: { mode: 'nearest', intersect: false },
          plugins: {
            legend: {
              display: props.series.length > 1,
              position: 'bottom',
              labels: { color: text2, font, boxWidth: 10, boxHeight: 10, usePointStyle: true },
            },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const v = (props.horizontal ? ctx.parsed.x : ctx.parsed.y) as number | null;
                  return v == null ? '' : `${props.series.length > 1 ? ctx.dataset.label + ': ' : ''}${fmt(v)}`;
                },
              },
            },
          },
          scales: {
            x: {
              grid: { display: !!props.horizontal, color: grid },
              ticks: { color: text2, font, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
              border: { display: false },
              beginAtZero: props.horizontal ? props.beginAtZero : undefined,
            },
            y: {
              grid: { display: !props.horizontal, color: grid },
              ticks: { color: text2, font, maxTicksLimit: 5 },
              border: { display: false },
              beginAtZero: props.horizontal ? undefined : props.beginAtZero,
            },
          },
        },
      };

      chart.current?.destroy();
      chart.current = new Chart(canvas.current, config);
    });
    return () => {
      cancelled = true;
    };
  }, [props.type, props.labels, props.series, props.unit, props.horizontal, props.spanGaps, themeTick]);

  useEffect(() => () => chart.current?.destroy(), []);

  return (
    <div style={{ position: 'relative', height: `${props.height ?? 180}px`, marginTop: '8px' }}>
      <canvas ref={canvas} role="img" aria-label={props.series.map((s) => s.label).join(', ')} />
    </div>
  );
}
