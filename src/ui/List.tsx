import type { ComponentChildren } from 'preact';
import { IconChevron } from '../app/icons';

/** A rounded white group of rows, like the iOS Settings app. */
export function List({ children }: { children: ComponentChildren }) {
  return <div class="list">{children}</div>;
}

/**
 * One row in a List. Give it onClick to make it tappable (shows a chevron),
 * or `trailing` to put a control such as a switch on the right.
 */
export function Row(props: {
  title: ComponentChildren;
  subtitle?: ComponentChildren;
  detail?: ComponentChildren;
  icon?: ComponentChildren;
  iconColor?: string;
  trailing?: ComponentChildren;
  onClick?: () => void;
}) {
  const content = (
    <>
      {props.icon && (
        <span class="row-icon" style={{ background: props.iconColor ?? 'var(--accent)' }}>
          {props.icon}
        </span>
      )}
      <span class="row-main">
        <span class="row-title">{props.title}</span>
        {props.subtitle && <span class="row-sub">{props.subtitle}</span>}
      </span>
      {props.detail && <span class="row-detail">{props.detail}</span>}
      {props.trailing}
      {props.onClick && <IconChevron class="row-chevron" />}
    </>
  );
  return props.onClick ? (
    <button type="button" class="row" onClick={props.onClick}>
      {content}
    </button>
  ) : (
    <div class="row">{content}</div>
  );
}
