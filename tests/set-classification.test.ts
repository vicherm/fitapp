import { describe, expect, it } from 'vitest'
import type { WorkoutSet } from '../src/db/types'
import { initialSetIsWarmup } from '../src/features/setClassification'

function set(isWarmup?: boolean): WorkoutSet {
  return {
    id: 'set', isDeleted: false, workoutExerciseId: 'exercise', setNumber: 1,
    weight: 20, reps: 8, timestamp: new Date(), isWarmup,
  }
}

describe('set classification prefill', () => {
  it('uses the most recent current set instead of the previous workout', () => {
    expect(initialSetIsWarmup([set(true), set(false)], [set(true)])).toBe(false)
    expect(initialSetIsWarmup([set(false), set(true)], [set(false)])).toBe(true)
  })

  it('uses the first previous set for the first current set', () => {
    expect(initialSetIsWarmup([], [set(false), set(true)])).toBe(false)
    expect(initialSetIsWarmup([], [set(true), set(false)])).toBe(true)
  })

  it('defaults to warmup when the relevant set is missing or unclassified', () => {
    expect(initialSetIsWarmup([], [])).toBe(true)
    expect(initialSetIsWarmup([], [set(), set(false)])).toBe(true)
    expect(initialSetIsWarmup([set()], [set(false)])).toBe(true)
  })
})
