export const SOCIAL_TITLE_LIMIT: number;
export const SOCIAL_CAPTION_LIMIT: number;
export const SOCIAL_FORMATS: readonly ['post', 'story', 'square'];
export const SOCIAL_TONES: readonly ['informative', 'inspiring'];
export const SOCIAL_TEMPLATES: readonly ['minimal', 'adventure', 'elevation'];
export const SOCIAL_ACCENTS: readonly ['green', 'blue', 'orange', 'teal', 'violet', 'rose'];
export const SOCIAL_METRICS: readonly ['distanceMetres', 'durationSeconds', 'ascentMetres'];
export const SOCIAL_METRIC_LIMIT: number;

export type SocialTone = (typeof SOCIAL_TONES)[number];
export type SocialMetric = (typeof SOCIAL_METRICS)[number];
export type SocialFacts = {
  activity: 'hiking' | 'cycling';
  format: (typeof SOCIAL_FORMATS)[number];
  tone: SocialTone;
} & Partial<Record<SocialMetric, number>>;

export type SocialSuggestion = {
  title: string;
  caption: string;
  template: (typeof SOCIAL_TEMPLATES)[number];
  accent: (typeof SOCIAL_ACCENTS)[number];
  metrics: SocialMetric[];
};

export function readSocialSuggestion(value: unknown, facts: SocialFacts): SocialSuggestion | null;
