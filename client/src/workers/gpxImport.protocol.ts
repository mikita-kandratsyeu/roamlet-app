import type { Coordinate, PlannedRoute, Waypoint } from '../domain/types';

export interface GpxImportRequest {
  file: File;
  language: 'en' | 'ru';
}

export interface GpxWaypointOrderRequest {
  operation: 'order-waypoints';
  trackPoints: Coordinate[];
  waypoints: Waypoint[];
}

export type GpxWorkerRequest = GpxImportRequest | GpxWaypointOrderRequest;

export type GpxImportResponse =
  { status: 'success'; route: PlannedRoute } | { status: 'error'; message: string };

export type GpxWaypointOrderResponse =
  | { status: 'success'; operation: 'order-waypoints'; waypoints: Waypoint[] }
  | { status: 'error'; message: string };

export type GpxWorkerResponse = GpxImportResponse | GpxWaypointOrderResponse;
