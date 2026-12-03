export const SOCIAL_TITLE_LIMIT = 80;
export const SOCIAL_CAPTION_LIMIT = 600;
export const SOCIAL_FORMATS = ['post', 'story', 'square'];
export const SOCIAL_TONES = ['informative', 'inspiring'];
export const SOCIAL_TEMPLATES = ['minimal', 'adventure', 'elevation'];
export const SOCIAL_ACCENTS = ['green', 'blue', 'orange', 'teal', 'violet', 'rose'];
export const SOCIAL_METRICS = ['distanceMetres', 'durationSeconds', 'ascentMetres'];
export const SOCIAL_METRIC_LIMIT = 100_000_000;

export function readSocialSuggestion(value, facts) {
  const fields = ['title', 'caption', 'template', 'accent', 'metrics'];
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).length !== fields.length ||
    !fields.every((key) => Object.hasOwn(value, key))
  )
    return null;
  const { title, caption, template, accent, metrics } = value;
  if (
    typeof title !== 'string' ||
    !title.trim() ||
    title.length > SOCIAL_TITLE_LIMIT ||
    /[\r\n]/.test(title) ||
    typeof caption !== 'string' ||
    !caption.trim() ||
    caption.length > SOCIAL_CAPTION_LIMIT ||
    !SOCIAL_TEMPLATES.includes(template) ||
    (template === 'elevation' && facts.ascentMetres === undefined) ||
    !SOCIAL_ACCENTS.includes(accent) ||
    !Array.isArray(metrics) ||
    metrics.length > SOCIAL_METRICS.length ||
    new Set(metrics).size !== metrics.length ||
    !metrics.every((metric) => SOCIAL_METRICS.includes(metric) && Object.hasOwn(facts, metric)) ||
    (metrics.length === 0 && SOCIAL_METRICS.some((metric) => Object.hasOwn(facts, metric)))
  )
    return null;
  return { title: title.trim(), caption: caption.trim(), template, accent, metrics };
}
