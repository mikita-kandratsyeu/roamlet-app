import type { ReactElement, ReactNode } from 'react';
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

function stroke() {
  return {
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
}

function BikeGlyph({ className, size = 32, children }: IconProps & { children: ReactNode }) {
  return (
    <svg className={className} {...svgProps(size)}>
      {children}
    </svg>
  );
}

function RoadBikeIcon(props: IconProps) {
  return (
    <BikeGlyph {...props}>
      <circle cx="5.25" cy="16.75" r="3" {...stroke()} />
      <circle cx="18.75" cy="16.75" r="3" {...stroke()} />
      <path d="M5.25 16.75 10.2 16.75 8.7 8.4h4.15L18.75 16.75" {...stroke()} />
      <path d="M12.85 8.4 15.15 16.75" {...stroke()} />
      <path d="M8.15 6.55h2.35M9.35 6.55v1.85" {...stroke()} />
      <path d="M12.85 8.4c1.55-.15 2.55.35 3.15 1.7.35.75.15 1.45-.15 1.85" {...stroke()} />
    </BikeGlyph>
  );
}

function GravelBikeIcon(props: IconProps) {
  return (
    <BikeGlyph {...props}>
      <circle cx="5.35" cy="16.7" r="3.25" {...stroke()} />
      <circle cx="18.65" cy="16.7" r="3.25" {...stroke()} />
      <path d="M5.35 16.7h4.7l-1.35-7.6h4.2l5.75 7.6" {...stroke()} />
      <path d="M12.9 9.1 15.05 16.7" {...stroke()} />
      <path d="M8.15 6.7h2.5M9.4 6.7V9.1" {...stroke()} />
      <path d="M12.9 9.1c1.7.15 2.85.85 3.55 2.15" {...stroke()} />
      <path d="M4.15 19.35c.7.45 1.55.45 2.25 0M17.5 19.35c.7.45 1.55.45 2.25 0" {...stroke()} />
    </BikeGlyph>
  );
}

function MountainBikeIcon(props: IconProps) {
  return (
    <BikeGlyph {...props}>
      <circle cx="5.4" cy="17" r="3.45" {...stroke()} />
      <circle cx="18.6" cy="17" r="3.45" {...stroke()} />
      <path d="M5.4 17h4.15L8.55 9.2h3.7l6.35 7.8" {...stroke()} />
      <path d="M12.25 9.2 14.35 17" {...stroke()} />
      <path d="M7.9 7.15h2.35M9.05 7.15v2.05" {...stroke()} />
      <path d="M12.25 9.2 15.7 7.35" {...stroke()} />
      <path d="M15.7 7.35v2.15" {...stroke()} />
      <path d="M14.55 11.35 16.9 14.7" {...stroke()} />
    </BikeGlyph>
  );
}

function CityBikeIcon(props: IconProps) {
  return (
    <BikeGlyph {...props}>
      <circle cx="5.4" cy="16.8" r="3.15" {...stroke()} />
      <circle cx="18.6" cy="16.8" r="3.15" {...stroke()} />
      <path d="M5.4 16.8h4.55L8.9 9.15h4.05L18.6 16.8" {...stroke()} />
      <path d="M12.95 9.15 14.9 16.8" {...stroke()} />
      <path d="M8.2 6.85h2.7M9.55 6.85v2.3" {...stroke()} />
      <path d="M12.95 9.15V6.55M11.7 6.55h2.7" {...stroke()} />
      <path d="M16.15 14.2a2.7 2.7 0 0 1 4.9 0" {...stroke()} />
    </BikeGlyph>
  );
}

function TouringBikeIcon(props: IconProps) {
  return (
    <BikeGlyph {...props}>
      <circle cx="5.4" cy="16.8" r="3.1" {...stroke()} />
      <circle cx="18.6" cy="16.8" r="3.1" {...stroke()} />
      <path d="M5.4 16.8h4.5L8.85 9.2h4.1L18.6 16.8" {...stroke()} />
      <path d="M12.95 9.2 15 16.8" {...stroke()} />
      <path d="M8.15 6.9h2.55M9.45 6.9v2.3" {...stroke()} />
      <path d="M12.95 9.2c1.45-.1 2.4.45 3.05 1.55" {...stroke()} />
      <path d="M6.15 12.15h2.35v1.7H6.15zM15.55 12.15H18v1.7h-2.45z" {...stroke()} />
    </BikeGlyph>
  );
}

function CargoBikeIcon(props: IconProps) {
  return (
    <BikeGlyph {...props}>
      <circle cx="7.6" cy="17" r="2.85" {...stroke()} />
      <circle cx="16.15" cy="17" r="2.85" {...stroke()} />
      <path d="M7.6 17h2.15L8.85 10.4h3.15L16.15 17" {...stroke()} />
      <path d="M12 10.4 13.55 17" {...stroke()} />
      <path d="M8.35 8.15h2.2M9.45 8.15v2.25" {...stroke()} />
      <path d="M12 10.4V8.35" {...stroke()} />
      <rect x="14.15" y="6.35" width="6.15" height="4.15" rx="0.7" {...stroke()} />
      <path d="M16.2 17h4.35" {...stroke()} />
    </BikeGlyph>
  );
}

function EbikeIcon(props: IconProps) {
  return (
    <BikeGlyph {...props}>
      <circle cx="5.35" cy="16.75" r="3.1" {...stroke()} />
      <circle cx="18.65" cy="16.75" r="3.1" {...stroke()} />
      <path d="M5.35 16.75h4.7L8.85 8.7h4.05L18.65 16.75" {...stroke()} />
      <path d="M12.9 8.7 15.05 16.75" {...stroke()} />
      <path d="M8.2 6.75h2.45M9.4 6.75v1.95" {...stroke()} />
      <path d="M12.9 8.7c1.4-.1 2.35.4 2.95 1.5" {...stroke()} />
      <rect x="9.55" y="11.15" width="2.55" height="3.55" rx="0.45" {...stroke()} />
      <path d="M10.85 10.15v1" {...stroke()} />
    </BikeGlyph>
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

export function BikeTypeIcon({
  type,
  className = 'bike-type-icon',
  size = 32,
}: IconProps & { type: BikeType }) {
  const Icon = bikeIcons[type];
  return <Icon className={className} size={size} />;
}
