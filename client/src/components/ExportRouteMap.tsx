import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { formatDistance } from '../domain/format';
import { exportBasemapStyle } from '../domain/mapTiles';
import { lineFeatures } from '../domain/mapAnnotations';
import type { Coordinate } from '../domain/types';

/** Print slot is 186mm × 140mm. Capture at that ratio so every device prints the same frame. */
const PRINT_MAP_WIDTH = 1200;
const PRINT_MAP_HEIGHT = 903;
const EARTH_CIRCUMFERENCE_METERS = 40_075_016.686;
const NO_WAYPOINTS: Coordinate[] = [];

type MapScale = { meters: number; pixels: number; displayWidth: number };

function mapScale(metersPerPixel: number, mapWidth: number): MapScale | null {
  if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) return null;
  const availablePixels = Math.min(mapWidth * 0.24, 160);
  if (availablePixels < 40) return null;
  const maximumMeters = metersPerPixel * availablePixels;
  const magnitude = 10 ** Math.floor(Math.log10(maximumMeters));
  const meters = [5, 2, 1]
    .map((factor) => factor * magnitude)
    .find((value) => value <= maximumMeters);
  return meters ? { meters, pixels: meters / metersPerPixel, displayWidth: mapWidth } : null;
}

function scaleFromMap(map: maplibregl.Map, requestedDisplayWidth?: number): MapScale | null {
  if (typeof map.getContainer !== 'function' || typeof map.unproject !== 'function') return null;
  const container = map.getContainer();
  const width = container.clientWidth;
  const height = container.clientHeight;
  const displayWidth = requestedDisplayWidth ?? width;
  if (width < 80 || height < 80 || displayWidth < 80) return null;
  const samplePixels = Math.min(width * 0.24, 160);
  const y = height / 2;
  const start = map.unproject([(width - samplePixels) / 2, y]);
  const end = map.unproject([(width + samplePixels) / 2, y]);
  const metersPerDisplayPixel = (start.distanceTo(end) / samplePixels) * (width / displayWidth);
  return mapScale(metersPerDisplayPixel, displayWidth);
}

function addRouteLayers(
  map: maplibregl.Map,
  segments: Coordinate[][],
  endpoints: Coordinate[],
  waypoints: Coordinate[],
) {
  map.addSource('export-route', { type: 'geojson', data: lineFeatures(segments) });
  map.addLayer({
    id: 'export-route-outline',
    type: 'line',
    source: 'export-route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 7 },
  });
  map.addLayer({
    id: 'export-route-line',
    type: 'line',
    source: 'export-route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#111111', 'line-width': 4 },
  });
  map.addSource('export-endpoints', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: endpoints.map((coordinates, index) => ({
        type: 'Feature',
        properties: { finish: index === 1 },
        geometry: { type: 'Point', coordinates },
      })),
    },
  });
  map.addLayer({
    id: 'export-endpoints',
    type: 'circle',
    source: 'export-endpoints',
    paint: {
      'circle-radius': 5,
      'circle-stroke-width': 2,
      'circle-stroke-color': ['case', ['get', 'finish'], '#ffffff', '#111111'],
      'circle-color': ['case', ['get', 'finish'], '#111111', '#ffffff'],
    },
  });
  if (waypoints.length) {
    map.addSource('export-waypoints', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: waypoints.map((coordinates, index) => ({
          type: 'Feature',
          properties: {
            number: String(index + 1),
            start: index === 0,
            finish: index === waypoints.length - 1,
          },
          geometry: { type: 'Point', coordinates },
        })),
      },
    });
    map.addLayer({
      id: 'export-waypoint-circles',
      type: 'circle',
      source: 'export-waypoints',
      paint: {
        'circle-radius': 10,
        'circle-color': ['case', ['get', 'start'], '#ffffff', '#111111'],
        'circle-stroke-color': '#111111',
        'circle-stroke-width': 2,
      },
    });
    map.addLayer({
      id: 'export-waypoint-numbers',
      type: 'symbol',
      source: 'export-waypoints',
      layout: {
        'text-field': ['get', 'number'],
        'text-font': ['Open Sans Bold'],
        'text-size': 10,
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': ['case', ['get', 'start'], '#111111', '#ffffff'],
        'text-halo-color': ['case', ['get', 'start'], '#ffffff', '#111111'],
        'text-halo-width': 0.5,
      },
    });
  }
}

export function ExportRouteMap({
  segments,
  waypoints = NO_WAYPOINTS,
  showMapScale = false,
  variant = 'basemap',
}: {
  segments: Coordinate[][];
  waypoints?: Coordinate[];
  showMapScale?: boolean;
  /** Basemap uses the Light map style, with an outline fallback when tiles are unavailable. */
  variant?: 'outline' | 'basemap';
}) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const printFrame = useRef<HTMLDivElement>(null);
  const printImage = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState(false);
  const [screenScale, setScreenScale] = useState<MapScale | null>(null);
  const [printScale, setPrintScale] = useState<MapScale | null>(null);
  const geometry = useMemo(() => {
    let previousLongitude: number | undefined;
    const unwrapped = segments.map((segment) =>
      segment.map((point): Coordinate => {
        let longitude = point[0];
        if (previousLongitude !== undefined) {
          longitude += 360 * Math.round((previousLongitude - longitude) / 360);
        }
        previousLongitude = longitude;
        return [longitude, point[1]];
      }),
    );
    const points = unwrapped.flat();
    if (!points.length) return null;
    const projected = unwrapped.map((segment) =>
      segment.map(([longitude, latitude]) => {
        const radians = (Math.max(-85.051129, Math.min(85.051129, latitude)) * Math.PI) / 180;
        return [longitude / 360, -Math.log(Math.tan(Math.PI / 4 + radians / 2)) / (2 * Math.PI)];
      }),
    );
    const all = projected.flat();
    const bounds = new maplibregl.LngLatBounds();
    for (const point of points) bounds.extend([point[0], point[1]]);
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const [x, y] of all) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const scale = Math.min(536 / Math.max(maxX - minX, 1e-8), 236 / Math.max(maxY - minY, 1e-8));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const toPreview = ([x, y]: number[]) => [
      300 + (x - centerX) * scale,
      150 + (y - centerY) * scale,
    ];
    const preview = projected.map((segment) => segment.map(toPreview));
    const projectedWaypoints = waypoints.map(([longitude, latitude]) => {
      const adjustedLongitude = longitude + 360 * Math.round((centerX * 360 - longitude) / 360);
      const radians = (Math.max(-85.051129, Math.min(85.051129, latitude)) * Math.PI) / 180;
      return toPreview([
        adjustedLongitude / 360,
        -Math.log(Math.tan(Math.PI / 4 + radians / 2)) / (2 * Math.PI),
      ]);
    });
    const centerLatitude =
      ((2 * Math.atan(Math.exp((0.5 - centerY) * 2 * Math.PI)) - Math.PI / 2) * 180) / Math.PI;
    const extent = Math.max(maxX - minX, maxY - minY);
    const fallbackMetersPerPreviewPixel =
      extent > 0 && scale > 0 && Number.isFinite(scale)
        ? (EARTH_CIRCUMFERENCE_METERS * Math.max(0, Math.cos((centerLatitude * Math.PI) / 180))) /
          scale
        : null;
    return {
      segments: unwrapped,
      points,
      bounds,
      preview,
      projectedWaypoints,
      fallbackMetersPerPreviewPixel,
      endpoints: [all[0], all[all.length - 1]].map(toPreview),
    };
  }, [segments, waypoints]);

  useEffect(() => {
    setReady(false);
    setScreenScale(null);
    if (variant === 'outline' || !container.current || !geometry) return;
    let map: maplibregl.Map | undefined;
    let disposed = false;
    let observer: ResizeObserver | undefined;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      map?.remove();
    };
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: exportBasemapStyle({ VITE_MAP_STYLE: import.meta.env.VITE_MAP_STYLE }),
        center: [geometry.points[0][0], geometry.points[0][1]],
        zoom: 12,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
      });
      map.getCanvas().removeAttribute('tabindex');
      const fit = () => {
        if (!map) return;
        const frame = map.getContainer?.();
        const width = frame?.clientWidth ?? 0;
        const height = frame?.clientHeight ?? 0;
        const pad =
          frame === printFrame.current
            ? 48
            : width >= 80 && height >= 80
              ? Math.min(32, Math.floor(Math.min(width, height) * 0.08))
              : 32;
        map.resize?.();
        map.fitBounds(geometry.bounds, { padding: pad, maxZoom: 15, duration: 0 });
      };
      fit();
      map.on('load', () => {
        if (disposed || !map) return;
        const ends = [geometry.points[0], geometry.points[geometry.points.length - 1]];
        addRouteLayers(map, geometry.segments, ends, waypoints);
        map.resize?.();
        fit();
      });
      map.on('idle', () => {
        if (!disposed) {
          setReady(true);
          setScreenScale(map ? scaleFromMap(map) : null);
        }
      });
      map.on('error', () => {
        if (!disposed) {
          setReady(false);
          dispose();
        }
      });
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => {
          if (!disposed) fit();
        });
        observer.observe(container.current.parentElement ?? container.current);
      }
    } catch {
      dispose();
    }
    return dispose;
  }, [geometry, variant, waypoints]);

  useEffect(() => {
    setPrintScale(null);
    if (variant === 'outline' || !printFrame.current || !geometry || !printImage.current) return;
    let map: maplibregl.Map | undefined;
    let disposed = false;
    const image = printImage.current;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      map?.remove();
    };
    const capture = () => {
      if (disposed || !map) return;
      try {
        const url = map.getCanvas().toDataURL('image/jpeg', 0.92);
        if (!url) return;
        image.src = url;
        image.classList.add('is-captured');
      } catch {
        // Cross-origin tiles can taint the canvas. The outline underneath still prints.
      }
    };
    try {
      map = new maplibregl.Map({
        container: printFrame.current,
        style: exportBasemapStyle({ VITE_MAP_STYLE: import.meta.env.VITE_MAP_STYLE }),
        center: [geometry.points[0][0], geometry.points[0][1]],
        zoom: 12,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        pixelRatio: 1,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
      map.getCanvas().removeAttribute('tabindex');
      const fitPrint = () => {
        map?.resize?.();
        map?.fitBounds(geometry.bounds, { padding: 48, maxZoom: 15, duration: 0 });
      };
      map.on('load', () => {
        if (disposed || !map) return;
        const ends = [geometry.points[0], geometry.points[geometry.points.length - 1]];
        addRouteLayers(map, geometry.segments, ends, waypoints);
        fitPrint();
      });
      map.on('idle', () => {
        if (!disposed) {
          capture();
          setPrintScale(map ? scaleFromMap(map, 703) : null);
        }
      });
      map.on('error', () => dispose());
      fitPrint();
    } catch {
      dispose();
    }
    return dispose;
  }, [geometry, variant, waypoints]);

  if (!geometry) return null;
  const outlineOnly = variant === 'outline';
  const showOutline = outlineOnly || !ready;
  const fallbackScale = geometry.fallbackMetersPerPreviewPixel
    ? mapScale(geometry.fallbackMetersPerPreviewPixel, 600)
    : null;
  const fallbackPrintScale = geometry.fallbackMetersPerPreviewPixel
    ? mapScale(geometry.fallbackMetersPerPreviewPixel, 703)
    : null;
  return (
    <figure
      className={`export-route-map${outlineOnly ? ' export-route-map--outline' : ''}`}
      aria-label={t('Route map preview')}
    >
      {(showOutline || !outlineOnly) && (
        <svg
          viewBox="0 0 600 300"
          role="img"
          aria-hidden={showOutline ? undefined : true}
          aria-label={showOutline ? t('Route outline') : undefined}
        >
          <g className="export-route-map-grid" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((index) => (
              <line key={`v-${index}`} x1={index * 150} y1="0" x2={index * 150} y2="300" />
            ))}
            {[0, 1, 2, 3].map((index) => (
              <line key={`h-${index}`} x1="0" y1={index * 75} x2="600" y2={index * 75} />
            ))}
          </g>
          {geometry.preview.map((segment, index) => (
            <polyline
              key={index}
              points={segment.map((point) => point.join(',')).join(' ')}
              fill="none"
              stroke="#111"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ paintOrder: 'stroke' }}
              className="export-route-map-line"
            />
          ))}
          {geometry.endpoints.map(([x, y], index) => (
            <circle
              key={index}
              className={
                index ? 'export-route-map-endpoint is-finish' : 'export-route-map-endpoint is-start'
              }
              cx={x}
              cy={y}
              r="6"
            />
          ))}
          {geometry.projectedWaypoints.map(([x, y], index) => (
            <g
              key={`waypoint-${index}`}
              className={`export-route-map-waypoint${index === 0 ? ' is-start' : ''}`}
            >
              <circle className="export-route-map-waypoint-outline" cx={x} cy={y} r="12" />
              <circle className="export-route-map-waypoint-marker" cx={x} cy={y} r="10" />
              <text x={x} y={y}>
                {index + 1}
              </text>
            </g>
          ))}
        </svg>
      )}
      {!outlineOnly && (
        <div ref={container} className={`export-route-map-canvas${ready ? ' is-ready' : ''}`} />
      )}
      {!outlineOnly && (
        <div
          ref={printFrame}
          className="export-route-map-capture"
          style={{ width: PRINT_MAP_WIDTH, height: PRINT_MAP_HEIGHT }}
          aria-hidden="true"
        />
      )}
      {!outlineOnly && <img ref={printImage} className="export-route-map-print" alt="" />}
      {showMapScale && (
        <>
          <div className="export-route-map-north" role="img" aria-label={t('North is up')}>
            <span aria-hidden="true">↑</span>
            <strong aria-hidden="true">N</strong>
          </div>
          {[
            { scale: screenScale ?? fallbackScale, variant: 'screen' },
            { scale: printScale ?? fallbackPrintScale, variant: 'print' },
          ].map(
            ({ scale, variant: scaleVariant }) =>
              scale && (
                <div
                  key={scaleVariant}
                  className={`export-route-map-scale export-route-map-scale--${scaleVariant}`}
                  role="img"
                  aria-hidden={scaleVariant === 'print' ? true : undefined}
                  aria-label={t('Map scale: {{distance}}', {
                    distance: formatDistance(scale.meters),
                  })}
                >
                  <span style={{ width: `${scale.pixels}px` }} />
                  <small>{formatDistance(scale.meters)}</small>
                </div>
              ),
          )}
        </>
      )}
      <div className="export-route-map-attribution">
        © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>
        {' · '}
        <a href="https://openmaptiles.org/">OpenMapTiles</a>
        {' · '}
        <a href="https://openfreemap.org/">OpenFreeMap</a>
      </div>
      {!outlineOnly && !ready && (
        <figcaption>{t('Route outline · basemap unavailable offline')}</figcaption>
      )}
    </figure>
  );
}
