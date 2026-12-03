export const CHAT_QUESTION_LIMIT: number;
export const CHAT_ANSWER_LIMIT: number;
export const CHAT_MAP_TARGETS: readonly ['largest-climb', 'longest-stage'];
export const CHAT_POINT_LIMIT: number;
export const CHAT_HISTORY_TURNS: number;
export const CHAT_CONDITION_LIMIT: number;
export const CHAT_CONDITION_LENGTH: number;
export const CHAT_PLACE_LIMIT: number;
export type ChatPlaceQuery = { name: string; city?: string };
export function validPlaceQuery(value: unknown): value is string;
export function chatPlaceQueries(
  value: unknown,
  messages: readonly { role: string; content: string }[],
): ChatPlaceQuery[];
export function chatCoordinates(
  messages: readonly { role: string; content: string }[],
): [number, number][];
export function validChatPlan(
  value: unknown,
  existingCount: number,
  coordinateCount: number,
  placeCount?: number,
): value is string[];
export function chatEditPlan(
  edit: unknown,
  existingCount: number,
  coordinateCount: number,
  placeCount?: number,
): string[] | null;
