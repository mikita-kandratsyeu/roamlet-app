import type { BikeType } from '../domain/bike';

const paths: Record<BikeType, string> = {
  road: 'M7 17a2 2 0 1 0 0 .01M17 17a2 2 0 1 0 0 .01M5 12h2l2-5h6l2 5h2M9 7l1 3M15 7l-1 3',
  gravel: 'M7 17a2 2 0 1 0 0 .01M17 17a2 2 0 1 0 0 .01M5 12h2l1.5-4.5h7L17 12h2M8.5 7.5l.5 2.5M15 7.5l-.5 2.5M10 12h4',
  mountain: 'M7 17a2 2 0 1 0 0 .01M17 17a2 2 0 1 0 0 .01M5 12h2l2.5-6h5L17 12h2M9 6l1.5 3M15 6l-1.5 3M11 12h2',
  city: 'M7 17a2 2 0 1 0 0 .01M17 17a2 2 0 1 0 0 .01M5 12h2l1.5-4h7L17 12h2M9 8h1v2M14 8h1v2',
  touring: 'M7 17a2 2 0 1 0 0 .01M17 17a2 2 0 1 0 0 .01M5 12h2l2-4.5h4.5L15 12h4M9 7.5V10M15 7.5V10',
  cargo: 'M6 17a2 2 0 1 0 0 .01M16 17a2 2 0 1 0 0 .01M4 12h3l2-5h6l1 3h4M10 7v3M14 7v3',
  ebike: 'M7 17a2 2 0 1 0 0 .01M17 17a2 2 0 1 0 0 .01M5 12h2l2-5h5l2 5h3M9 7l1 3M15 7l-1 3M12 9v2.5',
};

export function bikeTypeLabelKey(type: BikeType): string {
  const labels: Record<BikeType, string> = {
    road: 'Road bike',
    gravel: 'Gravel bike',
    mountain: 'Mountain bike',
    city: 'City bike',
    touring: 'Touring bike',
    cargo: 'Cargo bike',
    ebike: 'E-bike',
  };
  return labels[type];
}

export function BikeTypeIcon({
  type,
  className = 'bike-type-icon',
  size = 22,
}: {
  type: BikeType;
  className?: string;
  size?: number;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[type]} />
    </svg>
  );
}