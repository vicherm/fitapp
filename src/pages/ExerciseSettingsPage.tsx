import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import type { BodyPartGroup, Exercise } from '../db/types'
import { listBodyPartGroups } from '../data/bodyPartGroups'
import { deleteExercise, getExercise, updateExercise } from '../data/exercises'
import { getExerciseDisplayName } from '../lib/exerciseName'
import './ExerciseHistoryPage.css'

type SettingsPatch = Partial<Pick<Exercise, 'type' | 'bodyPartGroupId' | 'machine' | 'stravaExerciseType'>>

export default function ExerciseSettingsPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const [exercise, setExercise] = useState<Exercise | null>(null)
  const [bodyPartGroups, setBodyPartGroups] = useState<BodyPartGroup[]>([])
  const [stravaDraft, setStravaDraft] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [pendingSaves, setPendingSaves] = useState(0)
  const [deleteRequested, setDeleteRequested] = useState(false)
  const [deleteCountdown, setDeleteCountdown] = useState(5)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    let active = true
    setIsLoading(true)
    setError('')
    setExercise(null)
    setDeleteRequested(false)
    setDeleteCountdown(5)
    if (!id) {
      setIsLoading(false)
      setError('Exercise not found.')
      return
    }
    void Promise.all([getExercise(id), listBodyPartGroups()]).then(([nextExercise, groups]) => {
      if (!active) return
      setExercise(nextExercise)
      setBodyPartGroups(groups)
      setStravaDraft(nextExercise?.stravaExerciseType ?? '')
      if (!nextExercise) setError('Exercise not found.')
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Could not load exercise settings.')
    }).finally(() => {
      if (active) setIsLoading(false)
    })
    return () => { active = false }
  }, [id])

  useEffect(() => {
    if (!deleteRequested || deleteCountdown <= 0) return
    const timer = window.setTimeout(() => setDeleteCountdown((current) => current - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [deleteRequested, deleteCountdown])

  async function save(patch: SettingsPatch) {
    if (!exercise || exercise.id !== id) return
    setError('')
    setPendingSaves((count) => count + 1)
    try {
      await updateExercise(exercise.id, patch)
      setExercise((previous) => previous?.id === exercise.id ? { ...previous, ...patch } : previous)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save exercise settings.')
    } finally {
      setPendingSaves((count) => count - 1)
    }
  }

  function goBack() {
    if (location.state?.fromDetails === true) navigate(-1)
    else navigate(`/exercises/${id}`, { replace: true })
  }

  async function handleDeleteExercise() {
    if (!exercise || exercise.id !== id || !deleteRequested || deleteCountdown > 0 || isDeleting || pendingSaves > 0) return
    setError('')
    setIsDeleting(true)
    try {
      await deleteExercise(exercise.id)
      if (location.state?.fromDetails === true) navigate(-2)
      else navigate('/exercise-management', { replace: true })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not delete exercise.')
      setDeleteRequested(false)
      setIsDeleting(false)
    }
  }

  if (isLoading) return <div className="eh-loading">Loading…</div>

  return (
    <div className="eh">
      <header className="eh-header">
        <button className="eh-back" type="button" onClick={goBack} disabled={pendingSaves > 0 || isDeleting} aria-label="Back to exercise details">
          ←
        </button>
        <div className="eh-title-wrap">
          <p className="eh-subtitle">Exercise Settings</p>
          <h1 className="eh-title">{exercise ? getExerciseDisplayName(exercise) : 'Unknown exercise'}</h1>
        </div>
      </header>

      {error && <p className="eh-delete-error" role="alert">{error}</p>}
      {exercise && (
        <>
          <section className="eh-meta" aria-label="Exercise settings">
            <label className="eh-meta-row">
              <span className="eh-meta-label">Exercise type</span>
              <select className="eh-meta-select" value={exercise.type} onChange={(event) => {
                const type = event.target.value
                if (type === 'standard' || type === 'timed' || type === 'distance') void save({ type })
              }}>
                <option value="standard">Standard</option>
                <option value="timed">Timed activity</option>
                <option value="distance">Distance</option>
              </select>
            </label>
            <label className="eh-meta-row eh-inline-meta-row">
              <span className="eh-meta-label">Body Parts</span>
              <select className="eh-meta-select" value={exercise.bodyPartGroupId} onChange={(event) => void save({ bodyPartGroupId: event.target.value })}>
                {bodyPartGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
            </label>
            <label className="eh-meta-row eh-inline-meta-row eh-strava-meta-row">
              <span className="eh-meta-label">Strava</span>
              <input
                className="eh-meta-input"
                value={stravaDraft}
                onChange={(event) => {
                  const value = event.target.value
                  setStravaDraft(value)
                  void save({ stravaExerciseType: value.trim() || undefined })
                }}
                aria-label="Strava exercise type"
                placeholder="e.g. BARBELL_BENCH_PRESS"
              />
            </label>
            <label className="eh-meta-row eh-machine-row">
              <span className="eh-meta-label">Machine</span>
              <span className="eh-meta-value eh-machine-value">
                <input type="checkbox" checked={exercise.machine} onChange={(event) => void save({ machine: event.target.checked })} />
                {exercise.machine ? 'Yes' : 'No'}
              </span>
            </label>
          </section>

          {!deleteRequested ? (
            <button className="eh-delete-exercise" type="button" disabled={pendingSaves > 0} onClick={() => {
              setError('')
              setDeleteCountdown(5)
              setDeleteRequested(true)
            }}>
              Delete Exercise
            </button>
          ) : (
            <section className="eh-delete-confirmation" aria-label="Confirm exercise deletion">
              <p>Delete this exercise? Exercises with logged sets cannot be deleted.</p>
              <div className="eh-delete-confirmation-actions">
                <button className="eh-delete-exercise" type="button" disabled={deleteCountdown > 0 || isDeleting || pendingSaves > 0} onClick={() => void handleDeleteExercise()}>
                  {isDeleting ? 'Deleting...' : deleteCountdown > 0 ? `Confirm Delete (${deleteCountdown})` : 'Confirm Delete'}
                </button>
                <button className="eh-delete-cancel" type="button" disabled={isDeleting} onClick={() => setDeleteRequested(false)}>
                  Cancel
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
