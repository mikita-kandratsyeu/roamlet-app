import type {
  RouteCardAccent,
  RouteCardFormat,
  RouteCardRequest,
  RouteCardTemplate,
  RouteCardTheme,
} from './routeCard';
import { SOCIAL_METRIC_LIMIT, type SocialFacts } from '../../../shared/ai-social.mjs';
import type { PlannedRoute } from './types';

export const socialTemplateLabels = {
  minimal: 'Minimalism',
  adventure: 'Adventure',
  elevation: 'Relief',
} as const satisfies Record<RouteCardTemplate, string>;

export const socialAccentLabels = {
  green: 'Forest green',
  blue: 'Lake blue',
  orange: 'Sunset orange',
  teal: 'Lagoon turquoise',
  violet: 'Heather violet',
  rose: 'Berry pink',
} as const satisfies Record<RouteCardAccent, string>;

export function socialRouteFacts(
  { activity, stats }: Pick<PlannedRoute, 'activity' | 'stats'>,
  format: RouteCardFormat,
  ascent: number | undefined,
): Omit<SocialFacts, 'tone'> {
  const facts: Omit<SocialFacts, 'tone'> = { activity, format };
  for (const [key, value] of [
    ['distanceMetres', stats.distance],
    ['durationSeconds', stats.duration],
    ['ascentMetres', ascent],
  ] as const) {
    if (value !== undefined && Number.isFinite(value) && value >= 0 && value <= SOCIAL_METRIC_LIMIT)
      facts[key] = Math.round(value);
  }
  return facts;
}

export interface SocialExportPreferences {
  format: RouteCardFormat;
  theme: RouteCardTheme;
  template: RouteCardTemplate;
  accent: RouteCardAccent;
  privacyRadius: number;
  distance: boolean;
  duration: boolean;
  elevation: boolean;
}
export const DEFAULT_SOCIAL_EXPORT: SocialExportPreferences = {
  format: 'post',
  theme: 'light',
  template: 'adventure',
  accent: 'green',
  privacyRadius: 0,
  distance: true,
  duration: false,
  elevation: true,
};
export function validSocialExport(value: unknown): value is SocialExportPreferences {
  if (!value || typeof value !== 'object') return false;
  return (
    'format' in value &&
    typeof value.format === 'string' &&
    ['post', 'story', 'square'].includes(value.format) &&
    'theme' in value &&
    typeof value.theme === 'string' &&
    ['light', 'dark'].includes(value.theme) &&
    'template' in value &&
    typeof value.template === 'string' &&
    ['minimal', 'adventure', 'elevation'].includes(value.template) &&
    'accent' in value &&
    typeof value.accent === 'string' &&
    ['green', 'blue', 'orange', 'teal', 'violet', 'rose'].includes(value.accent) &&
    'privacyRadius' in value &&
    typeof value.privacyRadius === 'number' &&
    Number.isInteger(value.privacyRadius) &&
    value.privacyRadius >= 0 &&
    value.privacyRadius <= 10000 &&
    'distance' in value &&
    typeof value.distance === 'boolean' &&
    'duration' in value &&
    typeof value.duration === 'boolean' &&
    'elevation' in value &&
    typeof value.elevation === 'boolean'
  );
}

export function buildSocialCaption(
  request: Pick<RouteCardRequest, 'title' | 'activityLabel' | 'plannedLabel' | 'metrics'>,
): string {
  return [
    request.title,
    `${request.plannedLabel} · ${request.activityLabel}`,
    ...request.metrics.map(({ label, value }) => `${label}: ${value}`),
  ].join('\n');
}
