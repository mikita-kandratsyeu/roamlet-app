import { BIKE_LIMITS, validateBike, withBikeDefaults, type Bike } from './bike';
import { routeDb } from './storage';
import { validateRoute, validTimestamp, withRouteDefaults } from './routeValidation';
import type { PlannedRoute } from './types';

export const BACKUP_VERSION = 2;
export const BACKUP_VERSION_LEGACY = 1;
export const BACKUP_LIMITS = {
  bytes: 20 * 1024 * 1024,
  routes: 1000,
  bikes: BIKE_LIMITS.bikes,
  pointsPerRoute: 100000,
  totalPoints: 500000,
} as const;
export type ConflictMode = 'skip' | 'replace' | 'copy';

export interface LibraryBackupV1 {
  version: 1;
  exportedAt: string;
  routes: PlannedRoute[];
}

export interface LibraryBackup {
  version: 2;
  exportedAt: string;
  routes: PlannedRoute[];
  bikes: Bike[];
}

export type RouteBackup = LibraryBackup;

export interface ImportResult {
  imported: number;
  skipped: number;
  copied: number;
  replaced: number;
  bikesImported: number;
  bikesSkipped: number;
  bikesCopied: number;
  bikesReplaced: number;
}

function validateRoutes(routes: unknown): asserts routes is PlannedRoute[] {
  if (!Array.isArray(routes)) throw new Error('Invalid library backup.');
  if (routes.length > BACKUP_LIMITS.routes) throw new Error('Library backup exceeds route limits.');
  let total = 0;
  const ids = new Set<string>();
  for (const route of routes) {
    validateRoute(route);
    if (ids.has(route.id)) throw new Error('Duplicate route IDs in library backup.');
    ids.add(route.id);
    const points =
      route.segments.reduce((sum, segment) => sum + segment.length, 0) +
      route.waypoints.length +
      (route.directSegments?.reduce((sum, segment) => sum + segment.length, 0) ?? 0);
    total += points;
    if (points > BACKUP_LIMITS.pointsPerRoute || total > BACKUP_LIMITS.totalPoints)
      throw new Error('Library backup exceeds point limits.');
  }
}

function validateBikes(bikes: unknown): asserts bikes is Bike[] {
  if (!Array.isArray(bikes)) throw new Error('Invalid library backup.');
  if (bikes.length > BACKUP_LIMITS.bikes) throw new Error('Library backup exceeds bike limits.');
  const ids = new Set<string>();
  for (const bike of bikes) {
     validateBike(bike);
    if (ids.has(bike.id)) throw new Error('Duplicate bike IDs in library backup.');
    ids.add(bike.id);
  }
}

export function normalizeBackup(value: LibraryBackupV1 | LibraryBackup): LibraryBackup {
  if (value.version === BACKUP_VERSION_LEGACY) {
    return {
      version: BACKUP_VERSION,
      exportedAt: value.exportedAt,
      routes: value.routes,
      bikes: [],
    };
  }
  return {
    version: BACKUP_VERSION,
    exportedAt: value.exportedAt,
    routes: value.routes,
    bikes: value.bikes,
  };
}

/** Limits include geometry and waypoint coordinates, counting repeated points. */
export function validateBackup(value: unknown): asserts value is LibraryBackupV1 | LibraryBackup {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid library backup.');
  const data = value as Record<string, unknown>;
  if (data.version !== BACKUP_VERSION_LEGACY && data.version !== BACKUP_VERSION)
    throw new Error('Unsupported library backup version.');
  if (!validTimestamp(data.exportedAt)) throw new Error('Invalid library backup.');
  validateRoutes(data.routes);
  if (data.version === BACKUP_VERSION) validateBikes(data.bikes);
}

export function parseBackup(text: string): LibraryBackup {
  if (new TextEncoder().encode(text).byteLength > BACKUP_LIMITS.bytes)
    throw new Error('Library backup exceeds 20 MiB.');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Invalid library backup JSON.');
  }
  validateBackup(data);
  return normalizeBackup(data as LibraryBackupV1 | LibraryBackup);
}

export async function readBackupFile(file: File): Promise<LibraryBackup> {
  if (file.size > BACKUP_LIMITS.bytes) throw new Error('Library backup exceeds 20 MiB.');
  const text =
    typeof file.text === 'function'
      ? await file.text()
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Unable to read library backup.'));
          reader.readAsText(file);
        });
  return parseBackup(text);
}

export function exportBackup(routes: PlannedRoute[], bikes: Bike[] = []): string {
  const backup: LibraryBackup = {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    routes,
    bikes,
  };
  validateBackup(backup);
  const text = JSON.stringify(backup, null, 2);
  if (new TextEncoder().encode(text).byteLength > BACKUP_LIMITS.bytes)
    throw new Error('Library backup exceeds 20 MiB.');
  return text;
}

async function importBikes(bikes: Bike[], mode: ConflictMode): Promise<Pick<ImportResult, 'bikesImported' | 'bikesSkipped' | 'bikesCopied' | 'bikesReplaced'>> {
  const result = { bikesImported: 0, bikesSkipped: 0, bikesCopied: 0, bikesReplaced: 0 };
  for (const original of bikes) {
    const bike = withBikeDefaults(structuredClone(original));
    const exists = await routeDb.bikes.get(bike.id);
    if (exists && mode === 'skip') {
      result.bikesSkipped++;
      continue;
    }
    if (exists && mode === 'copy') {
      do {
        bike.id = crypto.randomUUID();
      } while (await routeDb.bikes.get(bike.id));
      bike.maintenance = bike.maintenance.map((entry) => ({ ...entry, id: crypto.randomUUID() }));
      result.bikesCopied++;
    } else if (exists) result.bikesReplaced++;
    await routeDb.bikes.put(bike);
    result.bikesImported++;
  }
  return result;
}

/** Conflicts are rechecked in the same transaction as all writes. No editor state is changed. */
export async function importBackup(
  value: unknown,
  routeMode: ConflictMode = 'copy',
  bikeMode: ConflictMode = 'copy',
): Promise<ImportResult> {
  validateBackup(value);
  if (!['skip', 'replace', 'copy'].includes(routeMode) || !['skip', 'replace', 'copy'].includes(bikeMode))
    throw new Error('Invalid import conflict choice.');
  const backup = parseBackup(JSON.stringify(value));
  return routeDb.transaction('rw', routeDb.routes, routeDb.bikes, async () => {
    const result: ImportResult = {
      imported: 0,
      skipped: 0,
      copied: 0,
      replaced: 0,
      bikesImported: 0,
      bikesSkipped: 0,
      bikesCopied: 0,
      bikesReplaced: 0,
    };
    for (const original of backup.routes) {
      const route = withRouteDefaults(structuredClone(original));
      const exists = await routeDb.routes.get(route.id);
      if (exists && routeMode === 'skip') {
        result.skipped++;
        continue;
      }
      if (exists && routeMode === 'copy') {
        do {
          route.id = crypto.randomUUID();
        } while (await routeDb.routes.get(route.id));
        route.waypoints = route.waypoints.map((waypoint) => ({
          ...waypoint,
          id: crypto.randomUUID(),
        }));
        result.copied++;
      } else if (exists) result.replaced++;
      await routeDb.routes.put(route);
      result.imported++;
    }
    Object.assign(result, await importBikes(backup.bikes, bikeMode));
    return result;
  });
}