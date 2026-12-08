import type { Activity, CyclingProfile, RoutingOptions } from './types';

export const BIKE_TYPES = ['regular', 'road', 'mountain', 'gravel'] as const;
export type BikeType = (typeof BIKE_TYPES)[number];
const LEGACY_BIKE_TYPES = ['city', 'touring', 'cargo', 'ebike'] as const;

export const MAINTENANCE_KINDS = ['chain', 'brakes', 'tires', 'drivetrain', 'general'] as const;
export type MaintenanceKind = (typeof MAINTENANCE_KINDS)[number];

export interface BikeMaintenanceEntry {
  id: string;
  date: string;
  kind: MaintenanceKind;
  note: string;
  odometerKm?: number;
}

export interface Bike {
  id: string;
  name: string;
  type: BikeType;
  speedKmh: number;
  note: string;
  maintenance: BikeMaintenanceEntry[];
  favorite?: boolean;
  createdAt: string;
  updatedAt: string;
}

export const BIKE_LIMITS = {
  bikes: 100,
  maintenancePerBike: 200,
  nameLength: 120,
  noteLength: 2000,
  maintenanceNoteLength: 500,
} as const;

export const DEFAULT_BIKE_SPEED_KMH: Record<BikeType, number> = {
  regular: 18,
  road: 28,
  mountain: 16,
  gravel: 22,
};

export function isBikeType(value: unknown): value is BikeType {
  return typeof value === 'string' && (BIKE_TYPES as readonly string[]).includes(value);
}

/** Maps stored bikes onto the four planner profiles. City, touring, cargo and e-bike become regular. */
export function canonicalBikeType(value: unknown): BikeType | null {
  if (isBikeType(value)) return value;
  if (typeof value === 'string' && (LEGACY_BIKE_TYPES as readonly string[]).includes(value))
    return 'regular';
  return null;
}

export function isMaintenanceKind(value: unknown): value is MaintenanceKind {
  return typeof value === 'string' && (MAINTENANCE_KINDS as readonly string[]).includes(value);
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function validMaintenanceDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 2100) return false;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function positiveSpeed(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 80;
}

function optionalOdometer(value: unknown): value is number | undefined {
  return (
    value === undefined ||
    (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1_000_000)
  );
}

export function validateMaintenanceEntry(value: unknown): asserts value is BikeMaintenanceEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid bike maintenance entry.');
  const entry = value as BikeMaintenanceEntry;
  if (
    typeof entry.id !== 'string' ||
    !entry.id.trim() ||
    !validMaintenanceDate(entry.date) ||
    !isMaintenanceKind(entry.kind) ||
    typeof entry.note !== 'string' ||
    entry.note.length > BIKE_LIMITS.maintenanceNoteLength ||
    !optionalOdometer(entry.odometerKm)
  )
    throw new Error('Invalid bike maintenance entry.');
}

/** Validates untrusted bike snapshots without coercing fields. */
export function validateBike(value: unknown): asserts value is Bike {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid bike data.');
  const bike = value as Bike;
  if (
    typeof bike.id !== 'string' ||
    !bike.id.trim() ||
    typeof bike.name !== 'string' ||
    !bike.name.trim() ||
    bike.name.length > BIKE_LIMITS.nameLength ||
    !canonicalBikeType(bike.type) ||
    !positiveSpeed(bike.speedKmh) ||
    typeof bike.note !== 'string' ||
    bike.note.length > BIKE_LIMITS.noteLength ||
    !Array.isArray(bike.maintenance) ||
    bike.maintenance.length > BIKE_LIMITS.maintenancePerBike ||
    (bike.favorite !== undefined && typeof bike.favorite !== 'boolean') ||
    typeof bike.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(bike.createdAt)) ||
    typeof bike.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(bike.updatedAt))
  )
    throw new Error('Invalid bike data.');
  const maintenanceIds = new Set<string>();
  for (const entry of bike.maintenance) {
    validateMaintenanceEntry(entry);
    if (maintenanceIds.has(entry.id)) throw new Error('Duplicate bike maintenance entry IDs.');
    maintenanceIds.add(entry.id);
  }
}

export function withBikeDefaults(bike: Bike): Bike {
  return {
    ...bike,
    type: canonicalBikeType(bike.type) ?? 'regular',
    note: bike.note ?? '',
    maintenance: bike.maintenance ?? [],
    favorite: bike.favorite ?? false,
  };
}

const MAINTENANCE_LABELS = {
  chain: 'Chain service',
  brakes: 'Brake service',
  tires: 'Tire service',
  drivetrain: 'Drivetrain service',
  general: 'General service',
} as const satisfies Record<MaintenanceKind, string>;

export function maintenanceLabelKey(kind: MaintenanceKind): string {
  return MAINTENANCE_LABELS[kind];
}

export function newestMaintenanceId(entries: readonly BikeMaintenanceEntry[]): string | null {
  return (
    entries.reduce<BikeMaintenanceEntry | null>((best, entry) => {
      if (!best || entry.date >= best.date) return entry;
      return best;
    }, null)?.id ?? null
  );
}

export function bikeForNewRoute(bikes: readonly Bike[], defaultBikeId: string | null): Bike | null {
  if (!defaultBikeId) return null;
  return bikes.find((bike) => bike.id === defaultBikeId) ?? null;
}

export function bikeMatchesQuery(bike: Bike, query: string, typeLabel: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  const haystack = [
    bike.name,
    bike.note,
    typeLabel,
    ...bike.maintenance.flatMap((entry) => [entry.note, entry.kind, entry.date]),
  ]
    .join(' ')
    .toLocaleLowerCase();
  return haystack.includes(needle);
}

export function cyclingProfileForBikeType(type: BikeType): CyclingProfile {
  switch (type) {
    case 'road':
      return 'cycling-road';
    case 'gravel':
      return 'cycling-gravel';
    case 'mountain':
      return 'cycling-mountain';
    default:
      return 'cycling-regular';
  }
}

const CYCLING_PROFILE_LABELS: Record<CyclingProfile, string> = {
  'cycling-regular': 'Regular cycling',
  'cycling-road': 'Road cycling',
  'cycling-mountain': 'Mountain biking',
  'cycling-gravel': 'Gravel cycling',
};

export function cyclingProfileLabelKey(profile: CyclingProfile): string {
  return CYCLING_PROFILE_LABELS[profile];
}

export function newBike(partial?: Partial<Pick<Bike, 'name' | 'type' | 'speedKmh'>>): Bike {
  const type = partial?.type && isBikeType(partial.type) ? partial.type : 'regular';
  const now = new Date().toISOString();
  return withBikeDefaults({
    id: crypto.randomUUID(),
    name: partial?.name?.trim() || '',
    type,
    speedKmh:
      partial?.speedKmh && positiveSpeed(partial.speedKmh)
        ? partial.speedKmh
        : DEFAULT_BIKE_SPEED_KMH[type],
    note: '',
    maintenance: [],
    createdAt: now,
    updatedAt: now,
  });
}

export type AiGarageBike = {
  name: string;
  type: BikeType;
  speedKmh: number;
  note?: string;
  maintenanceCount: number;
  recentMaintenance?: { date: string; kind: MaintenanceKind; note: string; odometerKm?: number }[];
};

export function bikeEditorPatch(
  bike: Bike,
  speeds: Record<Activity, number>,
  routingOptions: RoutingOptions,
) {
  return {
    selectedBikeId: bike.id,
    speeds: { ...speeds, cycling: bike.speedKmh },
    routingOptions: {
      ...routingOptions,
      cyclingProfile: cyclingProfileForBikeType(bike.type),
    },
  };
}

export function buildAiGarageBikes(
  bikes: readonly Bike[],
  focusId?: string | null,
): AiGarageBike[] {
  const selected =
    focusId && bikes.some((bike) => bike.id === focusId)
      ? bikes.filter((bike) => bike.id === focusId)
      : bikes;
  return selected.map((bike) => {
    const sorted = [...bike.maintenance].sort((a, b) => b.date.localeCompare(a.date));
    const note = bike.note.trim();
    return {
      name: bike.name.trim() || bike.type,
      type: bike.type,
      speedKmh: Math.round(bike.speedKmh * 10) / 10,
      ...(note && { note }),
      maintenanceCount: bike.maintenance.length,
      ...(sorted.length > 0 && {
        recentMaintenance: sorted.slice(0, 5).map((entry) => ({
          date: entry.date,
          kind: entry.kind,
          note: entry.note,
          ...(entry.odometerKm !== undefined && { odometerKm: Math.round(entry.odometerKm) }),
        })),
      }),
    };
  });
}
