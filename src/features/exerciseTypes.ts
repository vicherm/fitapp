import type { ExerciseType, WorkoutSet } from '../db/types'

export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function parseDuration(minutes: string, seconds: string): number | undefined {
  if (!/^\d+$/.test(minutes) || !/^\d+$/.test(seconds)) return undefined
  const m = Number(minutes)
  const s = Number(seconds)
  const total = m * 60 + s
  return s < 60 && Number.isSafeInteger(total) && total > 0 && total <= 2147483647 ? total : undefined
}

export function formatSet(set: WorkoutSet, type: ExerciseType, includeUnits = false): string {
  if (type === 'timed') return formatDuration(set.durationSeconds!)
  if (type === 'distance') return `${set.reps} × ${set.weight} kg × ${set.distanceMetres} m`
  return `${set.weight}${includeUnits ? ' kg' : ''} × ${set.reps}`
}
