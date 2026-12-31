import { createLocalRow, deleteLocalRow, getLocalDatabase, getLocalRow, listLocalRows, nextUpdatedAt, updateLocalRow, validateSnapshot, type LocalDatabase } from '../db/local'
import { mapWorkout, mapWorkoutExercise, mapWorkoutSet } from './mappers'
import type { Exercise, Workout, WorkoutExercise, WorkoutSet } from '../db/types'
import { getSettings } from './settings'
import { listExercises } from './exercises'
import { DEFAULT_WORKOUT_COMMENTS, STRENGTH_LIMIT } from '../features/workoutComments'

export async function listWorkouts(includeDeleted = false): Promise<Workout[]> {
  return (await listLocalRows('workouts', includeDeleted)).sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time)).map(mapWorkout)
}

export async function listOpenWorkouts(): Promise<Workout[]> {
  return (await listWorkouts()).filter((row) => row.endTime === undefined)
}

export async function closePreviousDayWorkouts(now = new Date()): Promise<number> {
  const db = getLocalDatabase()
  return db.transaction('rw', db.tables, async () => {
    const previous = (await listOpenWorkouts()).filter((row) => {
      const start = row.startTime
      return start < now && (start.getFullYear() !== now.getFullYear()
        || start.getMonth() !== now.getMonth() || start.getDate() !== now.getDate())
    })
    if (previous.length === 0) return 0
    const entries = await listWorkoutExercises(previous.map((row) => row.id))
    const sets = await listWorkoutSets(entries.map((row) => row.id))
    const workoutIdByEntry = new Map(entries.map((row) => [row.id, row.workoutId]))
    const lastSetByWorkout = new Map<string, Date>()
    for (const set of sets) {
      const id = workoutIdByEntry.get(set.workoutExerciseId)
      if (id === undefined) continue
      const last = lastSetByWorkout.get(id)
      if (!last || set.timestamp > last) lastSetByWorkout.set(id, set.timestamp)
    }
    for (const row of previous) {
      await updateWorkout(row.id, { endTime: lastSetByWorkout.get(row.id) ?? row.startTime })
    }
    return previous.length
  })
}

export async function getWorkout(id: string): Promise<Workout | null> {
  const row = await getLocalRow('workouts', id)
  return row ? mapWorkout(row) : null
}

export async function listWorkoutExercises(workoutIds?: string[], includeDeleted = false): Promise<WorkoutExercise[]> {
  return (await listLocalRows('workout_exercises', includeDeleted))
    .filter((row) => !workoutIds || workoutIds.includes(row.workout_id))
    .sort((a, b) => a.exercise_order - b.exercise_order).map(mapWorkoutExercise)
}

export async function listWorkoutSets(workoutExerciseIds?: string[], includeDeleted = false): Promise<WorkoutSet[]> {
  return (await listLocalRows('workout_sets', includeDeleted))
    .filter((row) => !workoutExerciseIds || workoutExerciseIds.includes(row.workout_exercise_id))
    .sort((a, b) => Date.parse(a.performed_at) - Date.parse(b.performed_at)).map(mapWorkoutSet)
}

export async function suggestStartingExercise(before: Date): Promise<Exercise | null> {
  const workouts = (await listWorkouts())
    .filter((workout) => workout.startTime < before)
    .sort((a, b) => b.startTime.getTime() - a.startTime.getTime())
    .slice(0, 10)
  if (workouts.length === 0) return null

  const entries = await listWorkoutExercises(workouts.map((workout) => workout.id))
  const [sets, exercises] = await Promise.all([
    listWorkoutSets(entries.map((entry) => entry.id)),
    listExercises(),
  ])
  const entryById = new Map(entries.map((entry) => [entry.id, entry]))
  const firstExerciseByWorkout = new Map<string, string>()
  for (const set of sets) {
    const entry = entryById.get(set.workoutExerciseId)
    if (entry && !firstExerciseByWorkout.has(entry.workoutId)) {
      firstExerciseByWorkout.set(entry.workoutId, entry.exerciseId)
    }
  }

  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise]))
  const counts = new Map<string, number>()
  for (const workout of workouts) {
    const exerciseId = firstExerciseByWorkout.get(workout.id)
    if (exerciseId && exerciseById.has(exerciseId)) {
      counts.set(exerciseId, (counts.get(exerciseId) ?? 0) + 1)
    }
  }

  let bestId: string | undefined
  let bestCount = 0
  for (const [exerciseId, count] of counts) {
    if (count > bestCount) {
      bestId = exerciseId
      bestCount = count
    }
  }
  return bestId ? exerciseById.get(bestId) ?? null : null
}

export async function createWorkout(input: Pick<Workout, 'gymId' | 'startTime'>): Promise<Workout> {
  return mapWorkout(await createLocalRow('workouts', {
    gym_id: input.gymId ?? null, start_time: input.startTime.toISOString(),
    end_time: null, note: null, is_deleted: false,
  }))
}

export async function updateWorkout(id: string, input: Partial<Pick<Workout, 'gymId' | 'note' | 'startTime' | 'endTime'>>): Promise<Workout> {
  return mapWorkout(await updateLocalRow('workouts', id, {
    ...('gymId' in input ? { gym_id: input.gymId ?? null } : {}),
    ...(input.note === undefined ? {} : { note: input.note.trim() || null }),
    ...(input.startTime === undefined ? {} : { start_time: input.startTime.toISOString() }),
    ...('endTime' in input ? { end_time: input.endTime?.toISOString() ?? null } : {}),
  }))
}

export async function deleteWorkout(id: string): Promise<void> {
  await deleteLocalRow('workouts', id)
}

export async function createWorkoutExercise(input: Omit<WorkoutExercise, 'id' | 'isDeleted'>): Promise<WorkoutExercise> {
  if (input.comment) await validateCommentSelection(input.comment)
  return mapWorkoutExercise(await createLocalRow('workout_exercises', {
    workout_id: input.workoutId, exercise_id: input.exerciseId, exercise_order: input.order,
    comment: input.comment ?? null, is_deleted: false,
  }))
}

async function validateCommentSelection(comment: string): Promise<void> {
  const options = (await getSettings())?.workoutCommentOptions ?? DEFAULT_WORKOUT_COMMENTS
  if (!options.includes(comment)) throw new Error('Select a comment from the configured list.')
}

export async function updateWorkoutExerciseComment(id: string, comment: string | undefined): Promise<WorkoutExercise> {
  if (comment !== undefined) await validateCommentSelection(comment)
  return mapWorkoutExercise(await updateLocalRow('workout_exercises', id, { comment: comment ?? null }))
}

export async function initialWorkoutExerciseComment(workout: Workout, exerciseId: string): Promise<string | undefined> {
  const entries = (await listWorkoutExercises()).filter((entry) => entry.exerciseId === exerciseId && entry.workoutId !== workout.id)
  const sets = await listWorkoutSets(entries.map((entry) => entry.id))
  const withSets = new Set(sets.map((set) => set.workoutExerciseId))
  const workouts = await listWorkouts()
  const previous = workouts.filter((item) => item.startTime < workout.startTime)
    .sort((a, b) => b.startTime.getTime() - a.startTime.getTime())
    .map((item) => entries.find((entry) => entry.workoutId === item.id && withSets.has(entry.id)))
    .find((entry) => entry !== undefined)
  return previous?.comment === STRENGTH_LIMIT ? STRENGTH_LIMIT : undefined
}

export async function getWorkoutExercise(workoutId: string, exerciseId: string): Promise<WorkoutExercise | null> {
  return (await listWorkoutExercises([workoutId])).find((row) => row.exerciseId === exerciseId) ?? null
}

export async function updateWorkoutSet(id: string, input: Partial<Pick<WorkoutSet, 'weight' | 'reps' | 'durationSeconds' | 'distanceMetres' | 'setNumber' | 'workoutExerciseId' | 'isWarmup'>>): Promise<WorkoutSet> {
  return mapWorkoutSet(await updateLocalRow('workout_sets', id, {
    ...(input.weight === undefined ? {} : { weight: input.weight }),
    ...(input.reps === undefined ? {} : { reps: input.reps }),
    ...(input.durationSeconds === undefined ? {} : { duration_seconds: input.durationSeconds }),
    ...(input.distanceMetres === undefined ? {} : { distance_metres: input.distanceMetres }),
    ...(input.setNumber === undefined ? {} : { set_number: input.setNumber }),
    ...(input.workoutExerciseId === undefined ? {} : { workout_exercise_id: input.workoutExerciseId }),
    ...(input.isWarmup === undefined ? {} : { is_warmup: input.isWarmup }),
  }))
}

export async function createWorkoutSet(input: Omit<WorkoutSet, 'id' | 'isDeleted' | 'isWarmup'> & { isWarmup: boolean }): Promise<WorkoutSet> {
  return mapWorkoutSet(await createLocalRow('workout_sets', {
    workout_exercise_id: input.workoutExerciseId, set_number: input.setNumber,
    weight: input.weight ?? null, reps: input.reps ?? null,
    duration_seconds: input.durationSeconds ?? null, distance_metres: input.distanceMetres ?? null,
    performed_at: input.timestamp.toISOString(), is_deleted: false,
    is_warmup: input.isWarmup,
  }))
}

export async function deleteWorkoutSet(id: string): Promise<void> {
  await deleteLocalRow('workout_sets', id)
}

export async function deleteWorkoutExercise(id: string): Promise<void> {
  await deleteLocalRow('workout_exercises', id)
}

export async function resequenceWorkoutSets(ids: string[]): Promise<void> {
  const db = getLocalDatabase()
  await db.transaction('rw', db.tables, async () => {
    await numberSets(db, ids)
    validateSnapshot(await db.snapshot(), db.userId)
  })
}

async function numberSets(db: LocalDatabase, ids: string[]): Promise<void> {
  for (const [index, id] of ids.entries()) {
    const row = await db.rows('workout_sets').get(id)
    if (!row || row.is_deleted) throw new Error('Set not found.')
    if (row.set_number !== index + 1) {
      await db.rows('workout_sets').put({
        ...row, set_number: index + 1, updated_at: nextUpdatedAt(row.updated_at), sync_status: 'pending',
      })
    }
  }
}

export async function moveWorkoutSet(id: string, targetId: string): Promise<void> {
  const db = getLocalDatabase()
  await db.transaction('rw', db.tables, async () => {
    const set = await db.rows('workout_sets').get(id)
    const target = await db.rows('workout_exercises').get(targetId)
    const source = set ? await db.rows('workout_exercises').get(set.workout_exercise_id) : undefined
    if (!set || set.is_deleted || !source || !target || target.is_deleted || source.workout_id !== target.workout_id) {
      throw new Error('Cannot move this set to the selected workout exercise.')
    }
    const sourceExercise = await db.rows('exercises').get(source.exercise_id)
    const targetExercise = await db.rows('exercises').get(target.exercise_id)
    if (!sourceExercise || !targetExercise || (sourceExercise.exercise_type ?? 'standard') !== (targetExercise.exercise_type ?? 'standard')) {
      throw new Error('Sets can only be moved between exercises of the same type.')
    }
    await db.rows('workout_sets').put({
      ...set, workout_exercise_id: targetId, updated_at: nextUpdatedAt(set.updated_at), sync_status: 'pending',
    })
    const emptyEntries: string[] = []
    for (const entryId of new Set([source.id, targetId])) {
      const rows = (await db.rows('workout_sets').where('workout_exercise_id').equals(entryId).toArray())
        .filter((row) => !row.is_deleted).sort((a, b) => Date.parse(a.performed_at) - Date.parse(b.performed_at))
      await numberSets(db, rows.map((row) => row.id))
      if (rows.length === 0) emptyEntries.push(entryId)
    }
    for (const entryId of emptyEntries) await deleteWorkoutExercise(entryId)
    validateSnapshot(await db.snapshot(), db.userId)
  })
}
