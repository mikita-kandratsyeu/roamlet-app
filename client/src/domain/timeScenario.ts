import { estimatePersonalTime, type PersonalTimeOptions } from './time';
import type { Activity, PlannedRoute } from './types';
import { subtractZonedSeconds } from './zonedTime';

export type TimeScenario = {
  movingSeconds: number;
  pauseSeconds: number;
  lowerSeconds: number;
  upperSeconds: number;
};

export type TimeScenarioComparison = {
  activity: Activity;
  current: TimeScenario;
  alternative: TimeScenario;
};

export function estimateTimeScenario(
  route: PlannedRoute,
  options: PersonalTimeOptions,
): TimeScenario | null {
  const estimate = estimatePersonalTime(route, options);
  if (!estimate) return null;
  const scenario = {
    movingSeconds: Math.round(estimate.moving),
    pauseSeconds: Math.round(options.stopsMinutes * 60),
    lowerSeconds: Math.floor(estimate.totalRange.lower),
    upperSeconds: Math.ceil(estimate.totalRange.upper),
  };
  return Object.values(scenario).every(
    (value) => Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000,
  )
    ? scenario
    : null;
}

export function latestScenarioDeparture(
  deadline: string,
  scenario: Pick<TimeScenario, 'lowerSeconds' | 'upperSeconds'> | null,
  timeZone: string | undefined,
) {
  if (
    !scenario ||
    !timeZone ||
    !Number.isSafeInteger(scenario.lowerSeconds) ||
    !Number.isSafeInteger(scenario.upperSeconds) ||
    scenario.lowerSeconds < 0 ||
    scenario.upperSeconds <= 0 ||
    scenario.upperSeconds < scenario.lowerSeconds
  )
    return null;
  return subtractZonedSeconds(deadline, scenario.upperSeconds, timeZone);
}
