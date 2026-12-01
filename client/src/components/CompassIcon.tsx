export function CompassIcon({ rotation = 0 }: { rotation?: number }) {
  return (
    <span className="map-compass" aria-hidden="true">
      <small className="map-compass-label">N</small>
      <svg
        className="map-compass-needle"
        viewBox="0 0 24 24"
        fill="none"
        focusable="false"
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        <path className="map-compass-south" d="M12 22 7 12h10Z" />
        <path className="map-compass-north" d="M12 2 7 12h10Z" />
        <path className="map-compass-facet" d="M12 2v10h5Z" />
        <circle className="map-compass-pivot" cx="12" cy="12" r="1.5" />
      </svg>
    </span>
  );
}
