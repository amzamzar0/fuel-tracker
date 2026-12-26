/*
  The shapes of the records the app stores. These match the schema in the Stage 1 plan.
  They live in domain/ so the MPG engine can use them without depending on the database code.
*/

/** Fields every stored record has, so devices can be synced later. */
export interface RecordBase {
  id: string; // random UUID
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
  deletedAt?: string; // set when deleted; the record is then hidden everywhere
}

export type DistanceMode = 'odometer' | 'trip';
export type DrivingCondition = 'motorway' | 'a-road' | 'town' | 'mixed';

export interface Vehicle extends RecordBase {
  /** Whose vehicle it is. Added in database version 2; older vehicles were given "me". */
  profileId?: string;
  make: string;
  model: string;
  year?: number;
  registration?: string;
  engineSizeCc?: number;
  fuelType: string; // 'E10' | 'E5' | 'Diesel' | custom
  tankCapacityLitres?: number;
  distanceMode: DistanceMode;
  currentMileage?: number;
  currentMileageDate?: string;
  notes?: string;
  archived?: boolean;
  /**
   * Share of this vehicle's use that is for business (0-100), for self-employed "actual costs" claims.
   * Its fuel and running costs count at this percentage in the tax summary. Missing means 100% for
   * someone's business vehicle; it is only used in the Receipts and tax screen.
   */
  businessPercent?: number;
  /** Colour of the vehicle's badge in the switcher, e.g. '#ff9500'. Picked automatically if missing. */
  colour?: string;
}

export interface FuelEntry extends RecordBase {
  vehicleId: string;
  dateTime: string; // local date-time, e.g. 2026-12-15T17:30
  stationId?: string;
  fuelType: string;
  litres: number; // e.g. 36.16
  pricePerLitrePence: number; // e.g. 142.9
  totalPence: number; // whole pence, e.g. 5167
  odometerMiles?: number;
  tripMiles?: number; // miles since the previous fill (trip counter reset at each fill)
  isFull: boolean;
  onReserve: boolean;
  missedPrevious: boolean; // "I forgot to log a fill-up before this one"
  drivingCondition?: DrivingCondition;
  notes?: string;
}

export interface Station extends RecordBase {
  name: string;
  brand?: string;
  area?: string;
  favourite?: boolean;
}

/**
 * A person whose costs are tracked. Everything belongs to "Me" for now; a second person
 * (e.g. a family member's receipts for tax) can be added later without changing the database.
 */
export interface Profile extends RecordBase {
  name: string;
}

export const DEFAULT_PROFILE_ID = 'me';

export type CostCategory =
  | 'mot'
  | 'insurance'
  | 'tax'
  | 'service'
  | 'oil'
  | 'tyres'
  | 'brakes'
  | 'repair'
  | 'parts'
  | 'parking'
  | 'fuel' // a fuel receipt entered as a cost (fill-ups logged on the Fuel tab are separate)
  | 'tolls' // tolls, congestion and clean-air zone charges
  | 'other';

/**
 * A maintenance job or other vehicle cost (a receipt).
 * vehicleId is optional so costs like parking can still be recorded without a car.
 */
export interface MaintenanceRecord extends RecordBase {
  profileId: string;
  vehicleId?: string;
  category: CostCategory;
  title: string;
  date: string; // 'YYYY-MM-DD'
  odometerMiles?: number;
  costPence?: number;
  provider?: string; // garage, insurer, car park...
  notes?: string;
  /** Business share of this cost (0-100). Missing: the vehicle's business %, or 100% with no vehicle. */
  businessPercent?: number;
}

/** A photo of a receipt, stored separately so lists stay fast. One per cost record. */
export interface ReceiptPhoto extends RecordBase {
  recordId: string;
  /** A resized JPEG as a data URL, so it can go straight into a JSON backup. */
  dataUrl: string;
}

/** A business journey, as evidence for the business-use percentage. */
export interface Trip extends RecordBase {
  profileId: string;
  vehicleId?: string;
  date: string; // 'YYYY-MM-DD'
  miles: number;
  purpose: string; // e.g. "Customer visit, Leeds"
  from?: string;
  to?: string;
}

/** Money coming in, e.g. a job paid by a customer (business income for self-employed tax). */
export interface Income extends RecordBase {
  profileId: string;
  date: string; // 'YYYY-MM-DD'
  amountPence: number;
  /** Who paid, e.g. a customer or company. */
  source: string;
  description?: string;
  notes?: string;
}

/** Something due by a date, a mileage, or both (whichever comes first). */
export interface Reminder extends RecordBase {
  profileId: string;
  vehicleId: string;
  category: CostCategory;
  title: string;
  dueDate?: string; // 'YYYY-MM-DD'
  dueOdometerMiles?: number;
  repeatMonths?: number;
  repeatMiles?: number;
  /** How many days before the due date it shows as "due soon". */
  leadDays: number;
  /** How many miles before the due mileage it shows as "due soon". */
  leadMiles: number;
  notes?: string;
  completedAt?: string; // 'YYYY-MM-DD'
}
