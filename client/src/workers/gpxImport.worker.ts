import { ensureGpxWorkerEnvironment } from './gpxImport.environment';
import { mergeWaypointsAlongTrack } from '../domain/routeInsertion';
import { MANUAL_STOP_LIMIT } from '../domain/manualRoute';
import type {
  GpxImportRequest,
  GpxImportResponse,
  GpxWorkerRequest,
  GpxWorkerResponse,
} from './gpxImport.protocol';

export async function runGpxImport(request: GpxImportRequest): Promise<GpxImportResponse> {
  try {
    if (request.file.size > 10 * 1024 * 1024) {
      throw new Error('GPX file exceeds the 10 MiB limit.');
    }
    const text = await request.file.text();
    ensureGpxWorkerEnvironment();
    const [{ importGpx }, { default: i18n }] = await Promise.all([
      import('../domain/gpx'),
      import('../i18n'),
    ]);
    await i18n.changeLanguage(request.language);
    return { status: 'success', route: importGpx(text) };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Something went wrong. Please try again.',
    };
  }
}

export async function runGpxWorker(request: GpxWorkerRequest): Promise<GpxWorkerResponse> {
  if (!('operation' in request)) return runGpxImport(request);
  try {
    if (
      request.trackPoints.length < 2 ||
      request.trackPoints.length + request.waypoints.length > MANUAL_STOP_LIMIT
    )
      throw new Error('Choose between 2 and 2,000 points for a manual route.');
    const track = request.trackPoints.map((coordinate) => ({
      id: crypto.randomUUID(),
      name: `${coordinate[1].toFixed(5)}, ${coordinate[0].toFixed(5)}`,
      coordinate,
    }));
    return {
      status: 'success',
      operation: 'order-waypoints',
      waypoints: mergeWaypointsAlongTrack(track, request.waypoints),
    };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Something went wrong. Please try again.',
    };
  }
}

if (typeof document === 'undefined' && typeof self !== 'undefined') {
  self.addEventListener('message', (event: MessageEvent<GpxWorkerRequest>) => {
    void runGpxWorker(event.data).then((response) => {
      try {
        self.postMessage(response);
      } catch {
        self.postMessage({ status: 'error', message: 'Something went wrong. Please try again.' });
      }
    });
  });
}
