import { describe, expect, it } from 'vitest'
import type { Gym, Workout, WorkoutExercise, WorkoutSet } from '../src/db/types'
import { calculateStatistics, getActiveHours } from '../src/features/statistics'

const gym: Gym = {
  id: 'gym', isDeleted: false, name: 'Gym', abbreviation: 'G', latitude: 0, longitude: 0,
}

function workout(id: string, day: number, endMinutes?: number): Workout {
  const startTime = new Date(2026, 11, day, 12)
  return {
    id, isDeleted: false, gymId: gym.id, startTime,
    endTime: endMinutes === undefined ? undefined : new Date(startTime.getTime() + endMinutes * 60_000),
  }
}

function exercise(item: Workout): WorkoutExercise {
  return { id: item.id, isDeleted: false, workoutId: item.id, exerciseId: 'exercise', order: 1 }
}

function set(item: Workout, id: string, seconds: number): WorkoutSet {
  return {
    id, isDeleted: false, workoutExerciseId: item.id, setNumber: 1,
    timestamp: new Date(item.startTime.getTime() + seconds * 1000),
  }
}

describe('workout timing statistics', () => {
  it('excludes below-threshold workouts only from time averages, including their denominators', () => {
    const valid = workout('valid', 1)
    const late = workout('late', 8, 20)
    const boundary = workout('boundary', 15)
    const workouts = [valid, late, boundary]
    const result = calculateStatistics(workouts, [gym], workouts.map(exercise), [
      set(valid, 'v2', 120), set(valid, 'v1', 0),
      set(late, 'l1', 0), set(late, 'l2', 59.999),
      set(boundary, 'b1', 0), set(boundary, 'b2', 60),
    ])

    expect(result.averageTimePerSetSeconds).toBe(45)
    expect(result.averageDurationMinutes).toBe(1.5)
    expect(result.workoutCount).toBe(3)
    expect(result.averageWorkoutsPerWeek).toBe(1)
    expect(result.averageSetsPerWorkout).toBe(2)
    expect(result.topGyms).toEqual([{ gym, workoutCount: 3 }])
  })

  describe('workouts by day of week', () => {
    it('counts all workouts by local weekday from Monday through Sunday, including late-logged workouts', () => {
      const monday = workout('monday', 7)
      const otherMonday = workout('other-monday', 14)
      const sunday = workout('sunday', 13)
      const late = workout('late', 8)
      const workouts = [sunday, monday, late, otherMonday]
      const result = calculateStatistics(workouts, [], [exercise(late)], [set(late, 'late-set', 0)])

      expect(result.workoutsByWeekday).toEqual([
        { day: 'Monday', count: 2 },
        { day: 'Tuesday', count: 1 },
        { day: 'Wednesday', count: 0 },
        { day: 'Thursday', count: 0 },
        { day: 'Friday', count: 0 },
        { day: 'Saturday', count: 0 },
        { day: 'Sunday', count: 1 },
      ])
    })

    it('shows every weekday with zero workouts when there are no workouts', () => {
      const result = calculateStatistics([], [], [], [])
      expect(result.workoutsByWeekday.map(({ day }) => day)).toEqual([
        'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
      ])
      expect(result.workoutsByWeekday.every(({ count }) => count === 0)).toBe(true)
    })

    it('maps every local weekday to its own bar', () => {
      const workouts = Array.from({ length: 7 }, (_, index) =>
        Array.from({ length: index + 1 }, (_, count) => workout(`${index}-${count}`, 7 + index)),
      ).flat()

      expect(calculateStatistics(workouts, [], [], []).workoutsByWeekday.map(({ count }) => count))
        .toEqual([1, 2, 3, 4, 5, 6, 7])
    })
  })

  describe('workouts by start hour', () => {
    it('shows only the first through last populated hours, retaining empty hours between them', () => {
      const hours = Array<number>(24).fill(0)
      hours[8] = 2
      hours[10] = 3
      expect(getActiveHours(hours)).toEqual([
        { hour: 8, count: 2 },
        { hour: 9, count: 0 },
        { hour: 10, count: 3 },
      ])
    })

    it('handles a single populated hour, both day boundaries, and no eligible hours', () => {
      const hours = Array<number>(24).fill(0)
      expect(getActiveHours(hours)).toEqual([])
      hours[23] = 1
      expect(getActiveHours(hours)).toEqual([{ hour: 23, count: 1 }])
      hours[0] = 1
      const activeHours = getActiveHours(hours)
      expect(activeHours).toHaveLength(24)
      expect(activeHours[0]).toEqual({ hour: 0, count: 1 })
      expect(activeHours[23]).toEqual({ hour: 23, count: 1 })
    })

    it('uses the local start hour, excludes invalid timing, and includes the 30-second boundary', () => {
      const midnight = { ...workout('midnight', 1), startTime: new Date(2026, 11, 1, 0, 0) }
      const evening = { ...workout('evening', 1), startTime: new Date(2026, 11, 1, 23, 59, 30) }
      const late = { ...workout('late', 1), startTime: new Date(2026, 11, 1, 12, 0) }
      const noSets = { ...workout('no-sets', 1), startTime: new Date(2026, 11, 1, 12, 30) }
      const result = calculateStatistics(
        [midnight, evening, late, noSets], [], [exercise(midnight), exercise(evening), exercise(late)],
        [set(midnight, 'm', 30), set(evening, 'e1', 0), set(evening, 'e2', 60), set(late, 'l', 29.999)],
      )

      expect(result.workoutsByHour).toHaveLength(24)
      expect(result.workoutsByHour[0]).toBe(1)
      expect(result.workoutsByHour[12]).toBe(1)
      expect(result.workoutsByHour[23]).toBe(1)
      expect(result.workoutsByHour.reduce((sum, count) => sum + count, 0)).toBe(3)
      expect(result.workoutCount).toBe(4)
    })

    it('provides all 24 empty hours when there are no workouts', () => {
      expect(calculateStatistics([], [], [], []).workoutsByHour).toEqual(Array<number>(24).fill(0))
    })
  })

  it('preserves duration handling for workouts without sets', () => {
    const valid = workout('valid', 1)
    const empty = workout('empty', 2, 5)
    const result = calculateStatistics([valid, empty], [gym], [exercise(valid)], [
      set(valid, 'v1', 0), set(valid, 'v2', 120),
    ])

    expect(result.averageTimePerSetSeconds).toBe(60)
    expect(result.averageDurationMinutes).toBe(3.5)
    expect(result.averageSetsPerWorkout).toBe(1)
  })

  it('returns zero time averages when all workouts are excluded or there are no workouts', () => {
    const late = workout('late', 1)
    const result = calculateStatistics([late], [gym], [exercise(late)], [set(late, 'l1', 0)])
    expect(result.averageTimePerSetSeconds).toBe(0)
    expect(result.averageDurationMinutes).toBe(0)
    expect(result.workoutCount).toBe(1)

    const empty = calculateStatistics([], [], [], [])
    expect(empty.averageTimePerSetSeconds).toBe(0)
    expect(empty.averageDurationMinutes).toBe(0)
  })
})
