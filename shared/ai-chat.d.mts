export const CHAT_QUESTION_LIMIT: number;
export const CHAT_ANSWER_LIMIT: number;
export const CHAT_MAP_TARGETS: readonly ['largest-climb', 'longest-stage'];
export const CHAT_POINT_LIMIT: number;
export const CHAT_HISTORY_TURNS: number;
export function chatCoordinates(
  messages: readonly { role: string; content: string }[],
): [number, number][];
export function validChatPlan(
  value: unknown,
  existingCount: number,
  coordinateCount: number,
): value is string[];
