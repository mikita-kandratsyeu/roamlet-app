export function readableTime(seconds, language) {
  const minute = language === 'ru' ? 'мин' : 'min';
  if (seconds > 0 && seconds < 60) return `${language === 'ru' ? 'меньше' : 'under'} 1 ${minute}`;
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${minutes} ${minute}`;
  const hour = `${hours} ${language === 'ru' ? 'ч' : 'h'}`;
  return rest ? `${hour} ${rest} ${minute}` : hour;
}

export function normalizeComparisonDurations(text, language) {
  const seconds =
    language === 'ru'
      ? /(?<![\p{L}\p{N}.,-])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)\s*(?:секунд[аы]?|сек|с)(?![\p{L}\p{N}/])/giu
      : /(?<![\p{L}\p{N}.,-])(\d{1,3}(?:[, \u00a0\u202f]\d{3})+|\d+)\s*(?:seconds?|secs?|s)(?![\p{L}\p{N}/])/giu;
  return text.replace(seconds, (original, amount) => {
    const value = Number(amount.replace(/\D/g, ''));
    return Number.isSafeInteger(value) && value >= 60 && value <= 100_000_000
      ? readableTime(value, language)
      : original;
  });
}
