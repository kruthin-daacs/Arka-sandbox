
export { ChartTypes, TimeGrain, TimeGrainAPIKey } from "da-insight-sdk";

import { TimeGrain } from "da-insight-sdk";


export const GRAIN_DAYS: Record<TimeGrain, number> = {
  [TimeGrain.DAILY]: 1,
  [TimeGrain.WEEKLY]: 7,
  [TimeGrain.MONTHLY]: 30,
};

export function grainFor(cadence: string | null): TimeGrain {
  switch ((cadence ?? "").toLowerCase()) {
    case "daily":
      return TimeGrain.DAILY;
    case "weekly":
      return TimeGrain.WEEKLY;
    default:
      return TimeGrain.MONTHLY;
  }
}
