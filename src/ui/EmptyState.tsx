import type { ComponentChildren } from 'preact';

export function EmptyState(props: { icon?: ComponentChildren; title: string; message: string; action?: ComponentChildren }) {
  return (
    <div class="empty">
      {props.icon}
      <h3>{props.title}</h3>
      <p>{props.message}</p>
      {props.action}
    </div>
  );
}
