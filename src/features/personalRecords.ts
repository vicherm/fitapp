import type { WorkoutSet } from '../db/types'

export interface PersonalRecordEvent {
  maximumWeight: boolean
  repetitions: number[]
}

export interface PersonalRecords {
  events: Map<string, PersonalRecordEvent>
  markedSetIds: Set<string>
  maximumWeight: WorkoutSet | null
  maximumWeightByRepetitions: Map<number, WorkoutSet>
}

export function getPersonalRecordGroupKey(gymId: string | undefined, separateByGym: boolean): string {
  if (!separateByGym) return 'all'
  return gymId === undefined ? 'unknown' : String(gymId)
}

export function calculatePersonalRecordsByGym(
  sets: WorkoutSet[],
  gymIdByWorkoutExerciseId: Map<string, string | undefined>,
  separateByGym: boolean,
): Map<string, PersonalRecords> {
  const setsByGroup = new Map<string, WorkoutSet[]>()
  for (const set of sets) {
    const key = getPersonalRecordGroupKey(gymIdByWorkoutExerciseId.get(set.workoutExerciseId), separateByGym)
    const groupSets = setsByGroup.get(key) ?? []
    groupSets.push(set)
    setsByGroup.set(key, groupSets)
  }

  return new Map([...setsByGroup.entries()].map(([key, groupSets]) => [key, calculatePersonalRecords(groupSets)]))
}

/** Derive PR progression from the complete chronological set history. */
export function calculatePersonalRecords(sets: WorkoutSet[]): PersonalRecords {
  const events = new Map<string, PersonalRecordEvent>()
  const markedSetIds = new Set<string>()
  const byRepetitions = new Map<number, WorkoutSet>()
  let maximumWeight: WorkoutSet | null = null

  const chronologicalSets = [...sets].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())

  for (const set of chronologicalSets) {
    if (set.weight === undefined || set.reps === undefined) continue
    const isMaximumWeight = maximumWeight === null || set.weight > maximumWeight.weight!
    const newRepetitionRecords: number[] = []
    for (let repetitions = 1; repetitions <= set.reps; repetitions += 1) {
      const previousByRepetitions = byRepetitions.get(repetitions)
      if (previousByRepetitions === undefined || set.weight > previousByRepetitions.weight!) {
        newRepetitionRecords.push(repetitions)
        byRepetitions.set(repetitions, set)
      }
    }

    if (set.id !== undefined) {
      events.set(set.id, {
        maximumWeight: isMaximumWeight,
        repetitions: newRepetitionRecords,
      })
      if (isMaximumWeight || newRepetitionRecords.length > 0) markedSetIds.add(set.id)
    }

    if (isMaximumWeight) maximumWeight = set
  }

  return {
    events,
    markedSetIds,
    maximumWeight,
    maximumWeightByRepetitions: byRepetitions,
  }
}
