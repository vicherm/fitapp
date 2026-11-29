import { describe, expect, it } from 'vitest'
import { formatDuration, formatSet, parseDuration } from '../src/features/exerciseTypes'
import { calculatePersonalRecords } from '../src/features/personalRecords'
import type { WorkoutSet } from '../src/db/types'

const set = (values: Partial<WorkoutSet>): WorkoutSet => ({
  id: crypto.randomUUID(), workoutExerciseId: 'entry', setNumber: 1,
  timestamp: new Date('2026-10-01T10:00:00Z'), ...values,
})

describe('exercise type values', () => {
  it('parses positive whole-minute and second durations within the storage range', () => {
    expect(parseDuration('1', '05')).toBe(65)
    expect(formatDuration(65)).toBe('1:05')
    for (const [minutes, seconds] of [['0', '0'], ['1', '60'], ['', '1'], ['1.5', '0'], ['35791395', '0']]) {
      expect(parseDuration(minutes, seconds)).toBeUndefined()
    }
    expect(parseDuration('35791394', '7')).toBe(2147483647)
  })

  it('formats each type and ignores timed sets for weight records', () => {
    const timed = set({ durationSeconds: 65 })
    const distance = set({ reps: 8, weight: 50, distanceMetres: 12.5 })
    expect(formatSet(timed, 'timed')).toBe('1:05')
    expect(formatSet(distance, 'distance')).toBe('8 × 50 kg × 12.5 m')
    expect(formatSet(distance, 'standard')).toBe('50 × 8')
    expect(calculatePersonalRecords([timed]).maximumWeight).toBeNull()
    expect(calculatePersonalRecords([distance]).maximumWeight?.id).toBe(distance.id)
  })
})
