import type { Gym, Workout, WorkoutExercise, WorkoutSet } from '../db/types'

interface GymStatistic {
  gym: Gym
  workoutCount: number
}

export interface Statistics {
  workoutCount: number
  workoutsByWeekday: { day: string; count: number }[]
  workoutsByHour: number[]
  averageWorkoutsPerWeek: number
  averageSetsPerWorkout: number
  averageTimePerSetSeconds: number
  averageDurationMinutes: number
  topGyms: GymStatistic[]
}

function startOfWeek(input: Date): Date {
  const date = new Date(input.getFullYear(), input.getMonth(), input.getDate())
  const day = date.getDay()
  const daysSinceMonday = (day + 6) % 7
  date.setDate(date.getDate() - daysSinceMonday)
  return date
}

export function getActiveHours(workoutsByHour: number[]): { hour: number; count: number }[] {
  const first = workoutsByHour.findIndex((count) => count > 0)
  if (first === -1) return []
  const last = workoutsByHour.findLastIndex((count) => count > 0)
  return workoutsByHour.slice(first, last + 1).map((count, index) => ({ hour: first + index, count }))
}

export function calculateStatistics(
  workouts: Workout[],
  gyms: Gym[],
  workoutExercises: WorkoutExercise[],
  workoutSets: WorkoutSet[],
): Statistics {
  const workoutsByWeekday = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    .map((day) => ({ day, count: 0 }))
  const workoutsByHour = Array<number>(24).fill(0)
  for (const workout of workouts) {
    workoutsByWeekday[(workout.startTime.getDay() + 6) % 7].count += 1
  }

  if (workouts.length === 0) {
    return {
      workoutCount: 0,
      workoutsByWeekday,
      workoutsByHour,
      averageWorkoutsPerWeek: 0,
      averageSetsPerWorkout: 0,
      averageTimePerSetSeconds: 0,
      averageDurationMinutes: 0,
      topGyms: [],
    }
  }

  const setsByWorkoutId = new Map<string, Date[]>()
  const workoutByExerciseId = new Map<string, string>()
  for (const workoutExercise of workoutExercises) {
    workoutByExerciseId.set(workoutExercise.id, workoutExercise.workoutId)
  }
  for (const workoutSet of workoutSets) {
    const workoutId = workoutByExerciseId.get(workoutSet.workoutExerciseId)
    if (workoutId === undefined) continue
    const timestamps = setsByWorkoutId.get(workoutId) ?? []
    timestamps.push(workoutSet.timestamp)
    setsByWorkoutId.set(workoutId, timestamps)
  }

  const totalSetCount = workouts.reduce(
    (total, workout) => total + (setsByWorkoutId.get(workout.id)?.length ?? 0),
    0,
  )

  const sortedWorkouts = [...workouts].sort((left, right) => left.startTime.getTime() - right.startTime.getTime())
  const firstWeek = startOfWeek(sortedWorkouts[0].startTime)
  const lastWeek = startOfWeek(sortedWorkouts[sortedWorkouts.length - 1].startTime)
  const weekCount = Math.max(1, Math.floor((lastWeek.getTime() - firstWeek.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1)

  let totalDurationMinutes = 0
  let totalSetDurationMilliseconds = 0
  let timedSetCount = 0
  let timedWorkoutCount = 0
  for (const workout of workouts) {
    const setTimes = setsByWorkoutId.get(workout.id) ?? []
    const latestSetTime = setTimes.reduce<Date | undefined>(
      (latest, timestamp) => (!latest || timestamp > latest ? timestamp : latest),
      undefined,
    )
    const setDurationMilliseconds = latestSetTime
      ? Math.max(0, latestSetTime.getTime() - workout.startTime.getTime())
      : 0
    if (setTimes.length > 0 && setDurationMilliseconds / setTimes.length < 30_000) continue

    workoutsByHour[workout.startTime.getHours()] += 1
    const endTime = latestSetTime ?? workout.endTime
    if (endTime) {
      totalDurationMinutes += Math.max(0, Math.floor((endTime.getTime() - workout.startTime.getTime()) / 60000))
    }
    timedWorkoutCount += 1
    if (setTimes.length > 0 && latestSetTime) {
      totalSetDurationMilliseconds += setDurationMilliseconds
      timedSetCount += setTimes.length
    }
  }

  const gymById = new Map(gyms.map((gym) => [gym.id, gym]))
  const workoutCountByGymId = new Map<string, number>()
  for (const workout of workouts) {
    if (workout.gymId === undefined) continue
    workoutCountByGymId.set(workout.gymId, (workoutCountByGymId.get(workout.gymId) ?? 0) + 1)
  }

  const topGyms = Array.from(workoutCountByGymId.entries())
    .map(([gymId, workoutCount]) => ({ gym: gymById.get(gymId), workoutCount }))
    .filter((entry): entry is GymStatistic => entry.gym !== undefined)
    .sort((left, right) => right.workoutCount - left.workoutCount || left.gym.name.localeCompare(right.gym.name))

  return {
    workoutCount: workouts.length,
    workoutsByWeekday,
    workoutsByHour,
    averageWorkoutsPerWeek: workouts.length / weekCount,
    averageSetsPerWorkout: totalSetCount / workouts.length,
    averageTimePerSetSeconds:
      timedSetCount === 0 ? 0 : totalSetDurationMilliseconds / timedSetCount / 1000,
    averageDurationMinutes: timedWorkoutCount === 0 ? 0 : totalDurationMinutes / timedWorkoutCount,
    topGyms,
  }
}
