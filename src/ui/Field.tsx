/*
  Form controls styled like iOS. Each one is a "controlled" input: the parent keeps the value
  and passes it in, and gets told about changes through onChange. This keeps form state in one place.
*/
import type { ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';

type InputMode = 'text' | 'decimal' | 'numeric';

export function TextField(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  suffix?: string;
  inputMode?: InputMode;
  type?: 'text' | 'date' | 'datetime-local' | 'time' | 'password' | 'url';
  /** id of a <datalist> with suggestions, e.g. stations you have used before. */
  list?: string;
  /** Marks a value the app filled in for you (e.g. read from a receipt photo) so you check it. */
  guessed?: boolean;
}) {
  const id = useId();
  return (
    <div class={props.guessed ? 'field guessed' : 'field'}>
      <label class="field-label" for={id}>
        {props.label}
      </label>
      <input
        id={id}
        type={props.type ?? 'text'}
        // inputMode="decimal" shows the number pad with a decimal point on iPhone.
        inputMode={props.inputMode}
        value={props.value}
        placeholder={props.placeholder}
        list={props.list}
        autoComplete="off"
        // Keys and addresses must not be auto-capitalised or "corrected" by the iPhone keyboard.
        autoCapitalize={props.type === 'password' || props.type === 'url' ? 'none' : undefined}
        spellcheck={props.type === 'password' || props.type === 'url' ? false : undefined}
        onInput={(e) => props.onChange((e.currentTarget as HTMLInputElement).value)}
      />
      {props.suffix && <span class="field-suffix">{props.suffix}</span>}
    </div>
  );
}

export function SelectField<T extends string>(props: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  guessed?: boolean;
}) {
  const id = useId();
  return (
    <div class={props.guessed ? 'field guessed' : 'field'}>
      <label class="field-label" for={id}>
        {props.label}
      </label>
      <select id={id} value={props.value} onChange={(e) => props.onChange((e.currentTarget as HTMLSelectElement).value as T)}>
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function TextAreaField(props: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <div class="field" style={{ alignItems: 'flex-start' }}>
      <label class="field-label" for={id} style={{ paddingTop: '12px' }}>
        {props.label}
      </label>
      <textarea
        id={id}
        rows={3}
        value={props.value}
        placeholder={props.placeholder}
        onInput={(e) => props.onChange((e.currentTarget as HTMLTextAreaElement).value)}
      />
    </div>
  );
}

/** iOS-style on/off switch. It is a real checkbox underneath, so it works with VoiceOver. */
export function Switch(props: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <input
      type="checkbox"
      role="switch"
      class="switch"
      aria-label={props.label}
      checked={props.checked}
      disabled={props.disabled}
      onChange={(e) => props.onChange((e.currentTarget as HTMLInputElement).checked)}
    />
  );
}

export function SwitchField(props: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <div class="field">
      <span class="row-main">
        <span class="row-title">{props.label}</span>
        {props.hint && <span class="row-sub">{props.hint}</span>}
      </span>
      <Switch label={props.label} checked={props.checked} onChange={props.onChange} disabled={props.disabled} />
    </div>
  );
}

/** A row of mutually exclusive choices, e.g. Full / Partial. */
export function Segmented<T extends string>(props: {
  label: string;
  value: T | null;
  options: { value: T; label: ComponentChildren }[];
  onChange: (value: T) => void;
}) {
  return (
    <div class="segmented" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={props.value === o.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SegmentedField<T extends string>(props: {
  label: string;
  value: T | null;
  options: { value: T; label: ComponentChildren }[];
  onChange: (value: T) => void;
}) {
  return (
    <div class="field">
      <span class="field-label">{props.label}</span>
      <Segmented {...props} />
    </div>
  );
}
