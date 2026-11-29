import type { WorkoutSet } from '../db/types'

export function initialSetIsWarmup(currentSets: WorkoutSet[], previousSets: WorkoutSet[]): boolean {
  const source = currentSets.length > 0 ? currentSets[currentSets.length - 1] : previousSets[0]
  return source?.isWarmup ?? true
}

export function setClassificationLabel(isWarmup: boolean | undefined): string {
  return isWarmup === undefined ? 'Unclassified' : isWarmup ? 'Warmup' : 'Working'
}
