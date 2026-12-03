export const CHAT_QUESTION_LIMIT = 600;
export const CHAT_ANSWER_LIMIT = 1000;
export const CHAT_MAP_TARGETS = ['largest-climb', 'longest-stage'];
export const CHAT_POINT_LIMIT = 50;
export const CHAT_HISTORY_TURNS = 2;
export const CHAT_CONDITION_LIMIT = 2;
export const CHAT_CONDITION_LENGTH = 160;
export const CHAT_PLACE_LIMIT = 4;

export function validPlaceQuery(value) {
  return (
    typeof value === 'string' &&
    value === value.trim() &&
    value.length >= 2 &&
    value.length <= 160 &&
    /^[\p{L}\p{M}\p{N} .,'’()«»\p{Pd}]+$/u.test(value) &&
    /\p{L}/u.test(value)
  );
}

export function chatPlaceQueries(value, messages) {
  if (!Array.isArray(value) || !value.length || value.length > CHAT_PLACE_LIMIT) return [];
  const userText = messages
    .filter(({ role }) => role === 'user')
    .map(({ content }) => content.toLowerCase());
  const present = (text) =>
    validPlaceQuery(text) && userText.some((message) => message.includes(text.toLowerCase()));
  const queries = [];
  for (const place of value) {
    if (
      !place ||
      typeof place !== 'object' ||
      Array.isArray(place) ||
      !Object.keys(place).every((key) =>
        ['name', 'city', 'sourceName', 'sourceCity'].includes(key),
      ) ||
      !validPlaceQuery(place.name) ||
      (Object.hasOwn(place, 'city') && !validPlaceQuery(place.city)) ||
      (Object.hasOwn(place, 'sourceName') && !present(place.sourceName)) ||
      (Object.hasOwn(place, 'sourceCity') && (!place.city || !present(place.sourceCity)))
    )
      return [];
    const name = present(place.name) ? place.name : place.sourceName;
    const city = present(place.city) ? place.city : place.sourceCity;
    if (!name || (place.city && !city) || !validPlaceQuery(city ? `${name}, ${city}` : name))
      return [];
    queries.push({ name, ...(city && { city }) });
  }
  return queries;
}

export function chatCoordinates(messages) {
  const points = [];
  const seen = new Set();
  for (const { role, content } of messages) {
    if (role !== 'user') continue;
    for (const [, lat, lon] of content.matchAll(
      /(?<![\d.,+-])([+-]?\d{1,2}\.\d+)\s*,\s*([+-]?\d{1,3}\.\d+)(?!\d|[.,]\d)/g,
    )) {
      const latitude = Number(lat);
      const longitude = Number(lon);
      if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) continue;
      const key = `${latitude},${longitude}`;
      if (seen.has(key)) continue;
      seen.add(key);
      points.push([longitude, latitude]);
      if (points.length === 12) return points;
    }
  }
  return points;
}

export function validChatPlan(value, existingCount, coordinateCount, placeCount = 0) {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    value.length <= CHAT_POINT_LIMIT &&
    new Set(value).size === value.length &&
    value.every((ref) => {
      if (typeof ref !== 'string' || !/^[PCL][1-9]\d?$/.test(ref)) return false;
      return (
        Number(ref.slice(1)) <=
        (ref[0] === 'P' ? existingCount : ref[0] === 'C' ? coordinateCount : placeCount)
      );
    })
  );
}
