/* Small helpers for naming and colouring vehicles. Pure, so they can be tested. */
import type { Vehicle } from './types';

/** Badge colours to choose from (Apple system colours that work in light and dark mode). */
export const VEHICLE_COLOURS = ['#007aff', '#ff9500', '#34c759', '#af52de', '#ff3b30', '#5ac8fa', '#ffcc00', '#8e8e93'];

export function vehicleName(v: Pick<Vehicle, 'make' | 'model'>): string {
  return `${v.make} ${v.model}`.trim();
}

/** The chosen colour, or a steady one picked from the vehicle's id so it never changes between visits. */
export function vehicleColour(v: Pick<Vehicle, 'id' | 'colour'>): string {
  if (v.colour) return v.colour;
  let h = 0;
  for (const ch of v.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return VEHICLE_COLOURS[h % (VEHICLE_COLOURS.length - 1)]; // never grey by default
}

/** A colour not yet used by another vehicle, for a new one. */
export function nextFreeColour(vehicles: Pick<Vehicle, 'id' | 'colour'>[]): string {
  const used = new Set(vehicles.map(vehicleColour));
  return VEHICLE_COLOURS.find((c) => !used.has(c)) ?? VEHICLE_COLOURS[vehicles.length % VEHICLE_COLOURS.length];
}

/**
 * Gives vehicles saved before colours existed a colour each, in the order they were added,
 * skipping colours already taken. Nothing is saved; it's only for display.
 */
export function withColours<T extends Pick<Vehicle, 'id' | 'colour'>>(vehicles: T[]): T[] {
  const used = new Set(vehicles.map((v) => v.colour).filter(Boolean));
  return vehicles.map((v) => {
    if (v.colour) return v;
    const colour = VEHICLE_COLOURS.find((c) => !used.has(c)) ?? vehicleColour(v);
    used.add(colour);
    return { ...v, colour };
  });
}
