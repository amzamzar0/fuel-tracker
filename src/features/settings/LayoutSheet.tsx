import { Sheet } from '../../ui/Sheet';
import { List, Row } from '../../ui/List';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { SelectField, SwitchField } from '../../ui/Field';
import { IconCheck } from '../../app/icons';
import { saveLayout, useLayout } from '../../app/layout';
import { ALL_TABS, PRESETS, startTab, TAB_LABELS, visibleTabs, type Layout, type PresetId, type TabId } from '../../domain/layout';

/** Settings > Use the app for: pick a preset, or choose your own tabs. Changes apply straight away. */
export function LayoutSheet(props: { open: boolean; onClose: () => void }) {
  const layout = useLayout();
  const tabs = visibleTabs(layout);
  const update = (next: Partial<Layout>) => saveLayout({ ...layout, ...next });

  const choosePreset = (preset: PresetId | 'custom') =>
    // Custom starts from whatever tabs show now, so you only change what you need to.
    update(preset === 'custom' && layout.preset !== 'custom' ? { preset, customTabs: tabs } : { preset });

  const toggleTab = (tab: TabId, on: boolean) => {
    const set = new Set(tabs);
    if (on) set.add(tab);
    else set.delete(tab);
    update({ customTabs: ALL_TABS.filter((t) => set.has(t)) });
  };

  return (
    <Sheet title="Use the App For" open={props.open} onClose={props.onClose} actionLabel="Done" onAction={props.onClose}>
      <SectionLabel>Presets</SectionLabel>
      <List>
        {(Object.keys(PRESETS) as PresetId[]).map((id) => (
          <Row
            key={id}
            title={PRESETS[id].label}
            subtitle={PRESETS[id].description}
            trailing={layout.preset === id ? <IconCheck class="switch-check" aria-label="Selected" /> : undefined}
            onClick={() => choosePreset(id)}
          />
        ))}
        <Row
          title="Custom"
          subtitle="Choose your own tabs."
          trailing={layout.preset === 'custom' ? <IconCheck class="switch-check" aria-label="Selected" /> : undefined}
          onClick={() => choosePreset('custom')}
        />
      </List>
      <SectionFooter>Tabs: {tabs.map((t) => TAB_LABELS[t]).join(' · ')}. Nothing is deleted when you change this; hidden screens keep all their data.</SectionFooter>

      {layout.preset === 'custom' && (
        <>
          <SectionLabel>Tabs</SectionLabel>
          <List>
            {ALL_TABS.map((t) => (
              <SwitchField
                key={t}
                label={TAB_LABELS[t]}
                checked={tabs.includes(t)}
                disabled={t === 'settings'}
                onChange={(on) => toggleTab(t, on)}
              />
            ))}
          </List>
          <SectionFooter>Settings always stays, so you can change this again.</SectionFooter>
        </>
      )}

      <SectionLabel>Start screen</SectionLabel>
      <List>
        <SelectField
          label="Opens on"
          value={startTab(layout)}
          onChange={(start) => update({ start })}
          options={tabs.map((t) => ({ value: t, label: TAB_LABELS[t] }))}
        />
      </List>
      <SectionFooter>The screen you see when you open the app.</SectionFooter>
    </Sheet>
  );
}
