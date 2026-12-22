import { useCallback, useEffect, useRef, useState } from 'react';
import type { EditorSnapshot } from '../domain/editorSnapshot';
import type { Coordinate, Waypoint } from '../domain/types';
import { importGpxFile, orderGpxWaypointsInWorker } from '../services/gpxImport';

export function useGpxImport(snapshot: EditorSnapshot) {
  const request = useRef<AbortController | null>(null);
  const pointPreparation = useRef<AbortController | null>(null);
  const latestSnapshot = useRef(snapshot);
  latestSnapshot.current = snapshot;
  const [importing, setImporting] = useState(false);
  const [preparingManualRoute, setPreparingManualRoute] = useState(false);
  const cancelImport = useCallback(() => {
    if (!request.current) return;
    request.current?.abort();
    request.current = null;
    setImporting(false);
  }, []);
  const cancelManualRoutePreparation = useCallback(() => {
    if (!pointPreparation.current) return;
    pointPreparation.current?.abort();
    pointPreparation.current = null;
    setPreparingManualRoute(false);
  }, []);
  useEffect(() => {
    cancelImport();
    cancelManualRoutePreparation();
  }, [snapshot, cancelImport, cancelManualRoutePreparation]);
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
      pointPreparation.current?.abort();
      pointPreparation.current = null;
    },
    [],
  );
  const importFile = useCallback(async (file: File) => {
    request.current?.abort();
    const controller = new AbortController();
    const requestedSnapshot = latestSnapshot.current;
    request.current = controller;
    setImporting(true);
    try {
      const route = await importGpxFile(file, controller.signal);
      if (
        controller.signal.aborted ||
        request.current !== controller ||
        latestSnapshot.current !== requestedSnapshot
      )
        return null;
      // Keep the signal alive through the unsaved-changes confirmation.
      return { route, signal: controller.signal };
    } catch (error) {
      if (
        controller.signal.aborted ||
        request.current !== controller ||
        latestSnapshot.current !== requestedSnapshot
      )
        return null;
      throw error;
    } finally {
      if (request.current === controller) setImporting(false);
    }
  }, []);
  const prepareManualRoute = useCallback(
    async (trackPoints: Coordinate[], waypoints: Waypoint[]) => {
      pointPreparation.current?.abort();
      const controller = new AbortController();
      const requestedSnapshot = latestSnapshot.current;
      pointPreparation.current = controller;
      setPreparingManualRoute(true);
      try {
        const points = await orderGpxWaypointsInWorker(trackPoints, waypoints, controller.signal);
        if (
          controller.signal.aborted ||
          pointPreparation.current !== controller ||
          latestSnapshot.current !== requestedSnapshot
        )
          return null;
        return points;
      } catch (error) {
        if (
          controller.signal.aborted ||
          pointPreparation.current !== controller ||
          latestSnapshot.current !== requestedSnapshot
        )
          return null;
        throw error;
      } finally {
        if (pointPreparation.current === controller) {
          pointPreparation.current = null;
          setPreparingManualRoute(false);
        }
      }
    },
    [],
  );
  return {
    importFile,
    importing,
    cancelImport,
    prepareManualRoute,
    preparingManualRoute,
    cancelManualRoutePreparation,
  };
}
