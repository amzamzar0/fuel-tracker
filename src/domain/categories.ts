/* Labels, colours and sensible defaults for each kind of cost or reminder. */
import type { CostCategory } from './types';

export interface CategoryInfo {
  label: string;
  colour: string;
  /** Default reminder title. */
  reminderTitle: string;
  repeatMonths?: number;
  repeatMiles?: number;
  /**
   * Renewals keep their anniversary: an MOT done early is still due on the same date next year
   * (for MOTs, up to a month early keeps the date). Other jobs repeat from when they were done.
   */
  keepsAnniversary: boolean;
}

export const CATEGORIES: Record<CostCategory, CategoryInfo> = {
  mot: { label: 'MOT', colour: '#34c759', reminderTitle: 'MOT due', repeatMonths: 12, keepsAnniversary: true },
  insurance: { label: 'Insurance', colour: '#007aff', reminderTitle: 'Insurance renewal', repeatMonths: 12, keepsAnniversary: true },
  tax: { label: 'Road tax', colour: '#5856d6', reminderTitle: 'Road tax due', repeatMonths: 12, keepsAnniversary: true },
  service: { label: 'Service', colour: '#ff9500', reminderTitle: 'Service due', repeatMonths: 12, repeatMiles: 10000, keepsAnniversary: false },
  oil: { label: 'Oil change', colour: '#a2845e', reminderTitle: 'Oil change due', repeatMonths: 12, repeatMiles: 6000, keepsAnniversary: false },
  tyres: { label: 'Tyres', colour: '#8e8e93', reminderTitle: 'Check tyres', keepsAnniversary: false },
  brakes: { label: 'Brakes', colour: '#ff3b30', reminderTitle: 'Check brakes', keepsAnniversary: false },
  repair: { label: 'Repair', colour: '#ff2d55', reminderTitle: 'Repair', keepsAnniversary: false },
  parts: { label: 'Parts', colour: '#30b0c7', reminderTitle: 'Parts', keepsAnniversary: false },
  fuel: { label: 'Fuel (receipt)', colour: '#ff9f0a', reminderTitle: 'Fuel', keepsAnniversary: false },
  tolls: { label: 'Tolls and charges', colour: '#bf5af2', reminderTitle: 'Toll or charge', keepsAnniversary: false },
  parking: { label: 'Parking', colour: '#64d2ff', reminderTitle: 'Parking permit renewal', repeatMonths: 12, keepsAnniversary: true },
  other: { label: 'Other', colour: '#aeaeb2', reminderTitle: 'Reminder', keepsAnniversary: false },
};

export const CATEGORY_OPTIONS = (Object.keys(CATEGORIES) as CostCategory[]).map((value) => ({ value, label: CATEGORIES[value].label }));
