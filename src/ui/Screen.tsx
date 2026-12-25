import type { ComponentChildren } from 'preact';

/** Every tab uses this wrapper: a large iOS-style title, an optional action button, then the content. */
export function Screen(props: {
  title: string;
  subtitle?: string;
  /** Shown under the title instead of a subtitle, e.g. the vehicle switcher. */
  below?: ComponentChildren;
  action?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <div class="screen">
      <header class="screen-header">
        <div>
          <h1>{props.title}</h1>
          {props.subtitle && <p class="subtitle">{props.subtitle}</p>}
          {props.below}
        </div>
        {props.action}
      </header>
      {props.children}
    </div>
  );
}

/** A grey label above a group, like iOS Settings. */
export function SectionLabel({ children }: { children: ComponentChildren }) {
  return <h2 class="section-label">{children}</h2>;
}

export function SectionFooter({ children }: { children: ComponentChildren }) {
  return <p class="section-footer">{children}</p>;
}
