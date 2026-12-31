import type { WorkoutSet } from '../db/types'

export interface SetClassificationSource {
  id: string
  isWarmup: boolean | null
}

export function setClassificationSource(currentSets: WorkoutSet[], previousSets: WorkoutSet[]): SetClassificationSource | null {
  const source = currentSets.length > 0 ? currentSets[currentSets.length - 1] : previousSets[0]
  return source ? { id: source.id, isWarmup: source.isWarmup ?? null } : null
}

export function initialSetIsWarmup(currentSets: WorkoutSet[], previousSets: WorkoutSet[]): boolean {
  return setClassificationSource(currentSets, previousSets)?.isWarmup ?? true
}

export function shouldSuggestWorkingSet(isWarmup: boolean, weight: number | undefined, previousSets: WorkoutSet[]): boolean {
  const firstWorkingWeight = previousSets.find((set) => set.isWarmup === false)?.weight
  return isWarmup && weight !== undefined && firstWorkingWeight !== undefined && weight >= firstWorkingWeight
}

export function restoredSetIsWarmup(
  currentSets: WorkoutSet[],
  previousSets: WorkoutSet[],
  draftIsWarmup: boolean,
  draftSource: SetClassificationSource | null | undefined,
): boolean {
  if (draftSource === undefined) return draftIsWarmup
  const source = setClassificationSource(currentSets, previousSets)
  return source?.id === draftSource?.id && source?.isWarmup === draftSource?.isWarmup
    ? draftIsWarmup
    : source?.isWarmup ?? true
}

export function setClassificationLabel(isWarmup: boolean | undefined): string {
  return isWarmup === undefined ? 'Unclassified' : isWarmup ? 'Warmup' : 'Working'
}
