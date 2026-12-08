import type { ReactElement } from 'react';
import type { BikeType } from '../domain/bike';

type IconProps = { className?: string; size?: number };

const svgProps = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  xmlns: 'http://www.w3.org/2000/svg',
  'aria-hidden': true as const,
});

function stroke(color = 'currentColor') {
  return {
    stroke: color,
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
}

function RoadBikeIcon({ className, size = 32 }: IconProps) {
  return (
    <svg className={className} {...svgProps(size)}>
      <circle cx="7" cy="17" r="2" {...stroke()} />
      <circle cx="17" cy="17" r="2" {...stroke()} />
      <path
        d="M4.5 13.5h2.3l1.55-3.85h5.9l1.55 3.85H19.5M9 8.25c.85-.75 2.15-.65 2.85.45.7 1.1 2.05 1.1 2.75 0 .7-1.1 2-1.2 2.85-.45"
        {...stroke()}
      />
      <path d="M10.35 9.1v3.1M13.65 9.1v3.1" {...stroke()} />
    </svg>
  );
}

function GravelBikeIcon({ className, size = 32 }: IconProps) {
  return (
    <svg className={className} {...svgProps(size)}>
      <circle cx="7" cy="17" r="2.25" {...stroke()} />
      <circle cx="17" cy="17" r="2.25" {...stroke()} />
      <path
        d="M4.5 13.5h2.15l1.45-3.65h6.1l1.45 3.65H19.5M9 8.35c.75-.7 1.95-.55 2.55.5.6 1.05 1.9 1.05 2.5 0 .6-1.05 1.8-1.2 2.55-.5"
        {...stroke()}
      />
      <path d="M10.15 9.05v3.2M13.85 9.05v3.2M8.5 13.5h7" {...stroke()} />
    </svg>
  );
}

function MountainBikeIcon({ className, size = 32 }: IconProps) {
  return (
    <svg className={className} {...svgProps(size)}>
      <circle cx="7.25" cy="17" r="2.5" {...stroke()} />
      <circle cx="16.75" cy="17" r="2.5" {...stroke()} />
      <path
        d="M4.25 13.5h2.35l2.25-5.55h4.3l2.25 5.55H19.75M8.4 7.9l1.2 2.7M15.6 7.9l-1.2 2.7M11.1 13.35h1.8"
        {...stroke()}
      />
      <path d="M14.8 11.2 17.2 9.2" {...stroke()} />
    </svg>
  );
}

function CityBikeIcon({ className, size = 32 }: IconProps) {
  return (
    <svg className={className} {...svgProps(size)}>
      <circle cx="7" cy="17" r="2.1" {...stroke()} />
      <circle cx="17" cy="17" r="2.1" {...stroke()} />
      <path
        d="M4.5 13.5h2l1.15-3h7.7l1.15 3H19.5M9.5 10.5h1.7M12.8 10.5h1.7M10.35 6.85h3.3"
        {...stroke()}
      />
      <path d="M10.35 6.85v3.15M13.65 6.85v3.15" {...stroke()} />
      <path d="M17.35 8.75a2.1 2.1 0 0 0-4.2 0" {...stroke()} />
    </svg>
  );
}

function TouringBikeIcon({ className, size = 32 }: IconProps) {
  return (
    <svg className={className} {...svgProps(size)}>
      <circle cx="7" cy="17" r="2.15" {...stroke()} />
      <circle cx="17" cy="17" r="2.15" {...stroke()} />
      <path
        d="M4.5 13.5h2l1.85-4h3.7l1.85 4H19.75M9.1 9.5v3M14.9 9.5v3"
        {...stroke()}
      />
      <path d="M5.5 11.25h2.5M16 11.25h2.5" {...stroke()} />
      <rect x="5.25" y="10.85" width="2.75" height="1.55" rx="0.35" {...stroke()} />
      <rect x="16" y="10.85" width="2.75" height="1.55" rx="0.35" {...stroke()} />
    </svg>
  );
}

function CargoBikeIcon({ className, size = 32 }: IconProps) {
  return (
    <svg className={className} {...svgProps(size)}>
      <circle cx="6.5" cy="17" r="1.95" {...stroke()} />
      <circle cx="14.5" cy="17" r="1.95" {...stroke()} />
      <path
        d="M3.75 13.5H6.2l1.1-3.15h3.1l.85 1.75h4.1l.7 1.4H20"
        {...stroke()}
      />
      <path d="M9 10.35v2.15M13.25 10.35v2.15" {...stroke()} />
      <rect x="15.6" y="8.15" width="3.65" height="2.85" rx="0.45" {...stroke()} />
      <path d="M15.6 9.55h3.65" {...stroke()} />
    </svg>
  );
}

function EbikeIcon({ className, size = 32 }: IconProps) {
  return (
    <svg className={className} {...svgProps(size)}>
      <circle cx="7" cy="17" r="2.1" {...stroke()} />
      <circle cx="17" cy="17" r="2.1" {...stroke()} />
      <path
        d="M4.5 13.5h2l1.65-4h5.15l1.65 4H19.5M9 8.25l.85 2.95M15 8.25l-.85 2.95"
        {...stroke()}
      />
      <rect x="11.15" y="9.55" width="1.7" height="2.75" rx="0.35" {...stroke()} />
      <path d="M12 8.35v1.2" {...stroke()} />
      <path
        d="M18.45 6.75 17.1 8.65l1.35.9 1.35-2.25-1.35-.55Z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

const bikeIcons: Record<BikeType, (props: IconProps) => ReactElement> = {
  road: RoadBikeIcon,
  gravel: GravelBikeIcon,
  mountain: MountainBikeIcon,
  city: CityBikeIcon,
  touring: TouringBikeIcon,
  cargo: CargoBikeIcon,
  ebike: EbikeIcon,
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

export function BikeTypeIcon({ type, className = 'bike-type-icon', size = 32 }: IconProps & { type: BikeType }) {
  const Icon = bikeIcons[type];
  return <Icon className={className} size={size} />;
}