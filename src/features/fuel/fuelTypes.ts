/** Fuel types offered in pickers. Stored values are short codes so statistics can group them. */
export const FUEL_TYPES = [
  { value: 'E10', label: 'Unleaded (E10)' },
  { value: 'E5', label: 'Super unleaded (E5)' },
  { value: 'Diesel', label: 'Diesel' },
  { value: 'Other', label: 'Other' },
];

export function fuelTypeLabel(code: string): string {
  if (code === 'mixed') return 'Mixed';
  return FUEL_TYPES.find((f) => f.value === code)?.value ?? code;
}
