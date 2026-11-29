import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { BodyPartGroup, ExerciseType } from '../../db/types'
import { listBodyPartGroups } from '../../data/bodyPartGroups'
import { createExercise, deleteExercise, getExercise, hasLoggedSets, updateExercise } from '../../data/exercises'
import './ExerciseEditor.css'

interface Props {
  exerciseId?: string
}

export default function ExerciseEditor({ exerciseId }: Props) {
  const navigate = useNavigate()
  const isNew = exerciseId === undefined

  const [name, setName] = useState('')
  const [bodyPartGroupId, setBodyPartGroupId] = useState<string | ''>('')
  const [machine, setMachine] = useState(false)
  const [type, setType] = useState<ExerciseType>('standard')
  const [notes, setNotes] = useState('')
  const [stravaExerciseType, setStravaExerciseType] = useState('')
  const [groups, setGroups] = useState<BodyPartGroup[]>([])
  const [error, setError] = useState('')
  const [hasLoggedData, setHasLoggedData] = useState(false)

  useEffect(() => {
    listBodyPartGroups().then(setGroups)
    if (!isNew) {
      Promise.all([
        getExercise(exerciseId!),
        hasLoggedSets(exerciseId!),
      ]).then(([ex, logged]) => {
        if (ex) {
          setName(ex.name)
          setBodyPartGroupId(ex.bodyPartGroupId)
          setMachine(ex.machine === true)
          setType(ex.type)
          setNotes(ex.notes ?? '')
          setStravaExerciseType(ex.stravaExerciseType ?? '')
        }
        setHasLoggedData(logged)
      })
    }
  }, [exerciseId, isNew])

  async function save() {
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Name is required')
      return
    }
    if (bodyPartGroupId === '') {
      setError('Body part group is required')
      return
    }

    try {
      if (isNew) {
        await createExercise({ name: trimmed, bodyPartGroupId, machine, type, notes: notes.trim() || undefined, stravaExerciseType: stravaExerciseType.trim() || undefined })
      } else {
        await updateExercise(exerciseId!, { name: trimmed, bodyPartGroupId, machine, type, notes: notes.trim() || undefined, stravaExerciseType: stravaExerciseType.trim() || undefined })
      }
      navigate(-1)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save exercise.')
    }
  }

  async function remove() {
    if (!exerciseId) return
    try {
      await deleteExercise(exerciseId)
      navigate(-1)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not delete exercise.')
    }
  }

  return (
    <div className="ee">
      <div className="ee-header">
        <button className="ee-back" onClick={() => navigate(-1)}>
          ←
        </button>
        <h1 className="ee-title">{isNew ? 'New Exercise' : 'Edit Exercise'}</h1>
      </div>

      <div className="ee-form">
        {error && <p className="ee-error">{error}</p>}

        <label className="ee-label">
          Name
          <input
            className="ee-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Bench Press"
            autoFocus={isNew}
          />
        </label>

        <label className="ee-label">
          Exercise Type
          <select className="ee-input" value={type} onChange={(event) => {
            const value = event.target.value
            if (value === 'standard' || value === 'timed' || value === 'distance') setType(value)
          }}>
            <option value="standard">Standard (weight and reps)</option>
            <option value="timed">Timed activity</option>
            <option value="distance">Distance (reps, weight and metres)</option>
          </select>
        </label>

        <label className="ee-machine">
          <input
            type="checkbox"
            checked={machine}
            onChange={(e) => setMachine(e.target.checked)}
          />
          Machine
        </label>

        <label className="ee-label">
          Strava Exercise Type
          <input
            className="ee-input"
            type="text"
            value={stravaExerciseType}
            onChange={(e) => setStravaExerciseType(e.target.value)}
            placeholder="e.g. BARBELL_BENCH_PRESS"
          />
        </label>

        <label className="ee-label">
          Body Part Group
          <select
            className="ee-input"
            value={bodyPartGroupId}
            onChange={(e) => setBodyPartGroupId(e.target.value)}
          >
            <option value="">— select —</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <button className="ee-manage-groups" type="button" onClick={() => navigate('/body-part-groups')}>
            Edit body part groups
          </button>
        </label>

        <label className="ee-label">
          Notes
          <textarea
            className="ee-input ee-textarea"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Optional notes…"
          />
        </label>

        <button className="ee-save-btn" onClick={save}>
          {isNew ? 'Add Exercise' : 'Save'}
        </button>

        {!isNew && (
          <>
            <button 
              className="ee-delete-btn" 
              onClick={remove}
              disabled={hasLoggedData}
            >
              Delete Exercise
            </button>
            {hasLoggedData && (
              <p className="ee-delete-disabled-info">
                Cannot delete exercise with logged sets. Clear all sets for this exercise first.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
