import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { WorkoutSet } from '../src/db/types'
import { initialSetIsWarmup, restoredSetIsWarmup, setClassificationSource, shouldSuggestWorkingSet } from '../src/features/setClassification'
import SetClassification from '../src/components/ui/SetClassification'

function set(isWarmup?: boolean): WorkoutSet {
  return {
    id: 'set', isDeleted: false, workoutExerciseId: 'exercise', setNumber: 1,
    weight: 20, reps: 8, timestamp: new Date(), isWarmup,
  }
}

describe('working set reminder', () => {
  const previous = [set(true), { ...set(false), weight: 40 }, { ...set(false), weight: 30 }]

  it('suggests working at or above the first working-set weight', () => {
    expect(shouldSuggestWorkingSet(true, 39.9, previous)).toBe(false)
    expect(shouldSuggestWorkingSet(true, 40, previous)).toBe(true)
    expect(shouldSuggestWorkingSet(true, 45, previous)).toBe(true)
    expect(shouldSuggestWorkingSet(false, 45, previous)).toBe(false)
  })

  it('does not suggest working without a current weight or a first working-set weight', () => {
    expect(shouldSuggestWorkingSet(true, undefined, previous)).toBe(false)
    expect(shouldSuggestWorkingSet(true, 40, [])).toBe(false)
    expect(shouldSuggestWorkingSet(true, 40, [set(), set(true)])).toBe(false)
    expect(shouldSuggestWorkingSet(true, 40, [{ ...set(false), weight: undefined }, set(false)])).toBe(false)
  })

  it('recognizes zero as a valid working weight', () => {
    expect(shouldSuggestWorkingSet(true, 0, [{ ...set(false), weight: 0 }])).toBe(true)
  })
})

describe('set classification prefill', () => {
  it('uses the most recent current set instead of the previous workout', () => {
    expect(initialSetIsWarmup([set(true), set(false)], [set(true)])).toBe(false)
    expect(initialSetIsWarmup([set(false), set(true)], [set(false)])).toBe(true)
  })

  describe('set classification icon', () => {
    it.each([
      [false, 'working', 'Working'],
      [true, 'warmup', 'Warmup'],
      [undefined, 'unknown', 'Unclassified'],
    ] as const)('shows an accessible icon without visible type text', (isWarmup, type, label) => {
      const markup = renderToStaticMarkup(createElement(SetClassification, { isWarmup }))
      expect(markup).toContain(`aria-label="${label} set"`)
      expect(markup).toContain(`is-${type}`)
      expect(markup).toContain('<svg')
      expect(markup).not.toContain(`>${label}<`)
    })

    it.each([
      [false, true],
      [true, false],
      [undefined, true],
    ] as const)('changes the classification when the icon is activated', (current, next) => {
      const onChange = vi.fn()
      const control = SetClassification({ isWarmup: current, onChange })
      control.props.onClick()
      expect(onChange).toHaveBeenCalledExactlyOnceWith(next)
    })

    it('can preserve focus while still changing the set type', () => {
      const onChange = vi.fn()
      const preventDefault = vi.fn()
      const control = SetClassification({ isWarmup: true, onChange, preserveFocus: true })
      expect(control.props.tabIndex).toBe(-1)
      control.props.onPointerDown({ preventDefault })
      control.props.onClick()
      expect(preventDefault).toHaveBeenCalledOnce()
      expect(onChange).toHaveBeenCalledExactlyOnceWith(false)
      expect(SetClassification({ isWarmup: true, onChange }).props.tabIndex).toBeUndefined()
    })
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

  it('refreshes the draft type when its source set is corrected', () => {
    const source = setClassificationSource([set(true)], [])
    expect(restoredSetIsWarmup([set(false)], [], true, source)).toBe(false)
    expect(restoredSetIsWarmup([set(true)], [], false, setClassificationSource([set(false)], []))).toBe(true)
    expect(restoredSetIsWarmup([], [set(false)], true, source)).toBe(false)
  })

  it('preserves a manually selected draft type when its source is unchanged', () => {
    const source = setClassificationSource([set(true)], [])
    expect(restoredSetIsWarmup([set(true)], [set(false)], false, source)).toBe(false)
    expect(restoredSetIsWarmup([{ ...set(false), id: 'earlier' }, set(true)], [], false, source)).toBe(false)
    expect(restoredSetIsWarmup([], [], false, null)).toBe(false)
    expect(restoredSetIsWarmup([set(true)], [], false, undefined)).toBe(false)
  })

  it('uses the new source if the original set is removed or replaced', () => {
    const source = setClassificationSource([set(false)], [])
    expect(restoredSetIsWarmup([], [], false, source)).toBe(true)
    expect(restoredSetIsWarmup([set()], [], false, source)).toBe(true)
    expect(restoredSetIsWarmup([{ ...set(true), id: 'other' }], [], false, source)).toBe(true)
  })
})
