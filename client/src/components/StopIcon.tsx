import { Armchair, Droplet, Utensils } from 'lucide-react';
import type { StopKind } from '../domain/types';

const icons = { water: Droplet, food: Utensils, rest: Armchair };

export function StopIcon({ kind, size = 16 }: { kind: StopKind; size?: number }) {
  const Icon = icons[kind];
  return <Icon size={size} aria-hidden="true" />;
}
