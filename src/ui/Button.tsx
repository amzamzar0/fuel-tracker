import type { ComponentChildren, JSX } from 'preact';

type Variant = 'primary' | 'secondary' | 'plain' | 'danger';

export function Button(
  props: { variant?: Variant; block?: boolean; children: ComponentChildren } & Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, 'class'>,
) {
  const { variant = 'primary', block, children, ...rest } = props;
  const classes = ['btn', variant !== 'primary' ? variant : '', block ? 'block' : ''].filter(Boolean).join(' ');
  return (
    <button type="button" class={classes} {...rest}>
      {children}
    </button>
  );
}

/** Round button with just an icon, e.g. the + in a screen header. Always give it a label for VoiceOver. */
export function IconButton(props: { label: string; onClick?: () => void; children: ComponentChildren }) {
  return (
    <button type="button" class="icon-btn" aria-label={props.label} title={props.label} onClick={props.onClick}>
      {props.children}
    </button>
  );
}
