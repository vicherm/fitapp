import { createLocalRow, deleteLocalRow, getLocalDatabase, getLocalRow, listLocalRows, updateLocalRow } from '../db/local'
import { mapExercise } from './mappers'
import type { Exercise } from '../db/types'

export async function listExercises(includeDeleted = false): Promise<Exercise[]> {
  return (await listLocalRows('exercises', includeDeleted)).sort((a, b) => a.name.localeCompare(b.name)).map(mapExercise)
}

export async function getExercise(id: string, includeDeleted = false): Promise<Exercise | null> {
  const row = await getLocalRow('exercises', id, includeDeleted)
  return row ? mapExercise(row) : null
}

export async function createExercise(input: Omit<Exercise, 'id' | 'isDeleted'>): Promise<Exercise> {
  return mapExercise(await createLocalRow('exercises', {
    name: input.name, body_part_group_id: input.bodyPartGroupId, machine: input.machine,
    exercise_type: input.type,
    notes: input.notes ?? null, strava_exercise_type: input.stravaExerciseType ?? null, is_deleted: false,
  }))
}

export async function updateExercise(id: string, input: Partial<Omit<Exercise, 'id'>>): Promise<Exercise> {
  const db = getLocalDatabase()
  return db.transaction('rw', db.tables, async () => {
    const current = await db.rows('exercises').get(id)
    if (!current) throw new Error('Exercise not found.')
    if (input.type !== undefined && input.type !== (current.exercise_type ?? 'standard')) {
      const entries = await db.rows('workout_exercises').where('exercise_id').equals(id).toArray()
      for (const entry of entries) {
        if (await db.rows('workout_sets').where('workout_exercise_id').equals(entry.id).count()) {
          throw new Error('Exercise type cannot be changed after sets have been logged.')
        }
      }
    }
    return mapExercise(await updateLocalRow('exercises', id, {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.bodyPartGroupId === undefined ? {} : { body_part_group_id: input.bodyPartGroupId }),
      ...(input.machine === undefined ? {} : { machine: input.machine }),
      ...(input.type === undefined ? {} : { exercise_type: input.type }),
      ...(input.notes === undefined ? {} : { notes: input.notes ?? null }),
      ...(input.stravaExerciseType === undefined ? {} : { strava_exercise_type: input.stravaExerciseType ?? null }),
    }))
  })
}

export async function hasLoggedSets(exerciseId: string): Promise<boolean> {
  const db = getLocalDatabase()
  const entries = await db.rows('workout_exercises').where('exercise_id').equals(exerciseId).toArray()
  for (const entry of entries) {
    const count = await db.rows('workout_sets').where('workout_exercise_id').equals(entry.id).filter((set) => !set.is_deleted).count()
    if (count > 0) {
      return true
    }
  }
  return false
}

export async function deleteExercise(id: string): Promise<void> {
  const db = getLocalDatabase()
  await db.transaction('rw', db.tables, async () => {
    if (await hasLoggedSets(id)) {
      throw new Error('Cannot delete exercise with logged sets.')
    }
    const entries = await db.rows('workout_exercises').where('exercise_id').equals(id).toArray()
    for (const entry of entries) {
      if (!entry.is_deleted) await deleteLocalRow('workout_exercises', entry.id)
    }
    await deleteLocalRow('exercises', id)
  })
}
