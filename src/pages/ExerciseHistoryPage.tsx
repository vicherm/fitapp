import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import type { BodyPartGroup, Exercise, Workout, WorkoutSet } from '../db/types'
import { listBodyPartGroups } from '../data/bodyPartGroups'
import { deleteExercise, getExercise, updateExercise } from '../data/exercises'
import { listGyms } from '../data/gyms'
import { getExerciseDisplayName } from '../lib/exerciseName'
import SetClassification from '../components/ui/SetClassification'
import { formatSet, parseDuration } from '../features/exerciseTypes'
import {
  createWorkoutExercise,
  deleteWorkoutSet,
  listWorkoutExercises,
  listWorkoutSets,
  listWorkouts,
  updateWorkoutSet,
  moveWorkoutSet,
  resequenceWorkoutSets,
} from '../data/workouts'
import {
  calculatePersonalRecords,
  calculatePersonalRecordsByGym,
  getPersonalRecordGroupKey,
  type PersonalRecords,
} from '../features/personalRecords'
import './ExerciseHistoryPage.css'

interface WorkoutGroup {
  workout: Workout
  gymAbbreviation: string
  sets: WorkoutSet[]
}

type SetDraftMap = Record<string, { weight: string; reps: string; distance: string; minutes: string; seconds: string }>
type MetaField = 'name' | 'bodyPartGroupId' | 'notes' | 'stravaExerciseType' | null
interface SetCorrection {
  sourceExerciseId: string
  workoutId: string
  setId: string
  targetExerciseId?: string
}

function summarizePersonalRecords(records: Map<number, WorkoutSet>): Array<[number, WorkoutSet]> {
  const entries = [...records.entries()].sort(([left], [right]) => left - right)
  return entries.filter(([, set], index) => index === entries.length - 1 || set.weight !== entries[index + 1][1].weight)
}

function formatWorkoutDate(input: Date): string {
  const year = input.getFullYear()
  const month = String(input.getMonth() + 1).padStart(2, '0')
  const day = String(input.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatSetTime(input: Date): string {
  const hours = String(input.getHours()).padStart(2, '0')
  const minutes = String(input.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

function resolveGymAbbreviation(gymId: string | undefined, gymById: Map<string, string>): string {
  if (!gymId) return 'UNKN'
  return gymById.get(gymId) ?? 'UNKN'
}

function parseWeightInput(value: string): number | null {
  const normalized = value.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function parseRepsInput(value: string): number | null {
  const normalized = value.trim()
  if (!/^\d+$/.test(normalized)) return null
  const parsed = Number(normalized)
  return Number.isInteger(parsed) ? parsed : null
}

export default function ExerciseHistoryPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { id } = useParams<{ id: string }>()

  const exerciseId = useMemo(() => id ?? '', [id])
  const [isLoading, setIsLoading] = useState(true)
  const [exercise, setExercise] = useState<Exercise | null>(null)
  const [groups, setGroups] = useState<WorkoutGroup[]>([])
  const [drafts, setDrafts] = useState<SetDraftMap>({})
  const [personalRecordsByGym, setPersonalRecordsByGym] = useState<Map<string, PersonalRecords>>(
    () => new Map([['all', calculatePersonalRecords([])]]),
  )
  const [personalRecordGroupKeyBySetId, setPersonalRecordGroupKeyBySetId] = useState<Map<string, string>>(new Map())
  const [personalRecordGymLabels, setPersonalRecordGymLabels] = useState<Map<string, string>>(new Map())
  const [editingSetId, setEditingSetId] = useState<string | null>(null)
  const [classificationError, setClassificationError] = useState<string | null>(null)
  const [isSavingClassification, setIsSavingClassification] = useState(false)
  const [extraSaveError, setExtraSaveError] = useState<string | null>(null)
  const [pendingExtraSaves, setPendingExtraSaves] = useState(0)
  const [bodyPartGroups, setBodyPartGroups] = useState<BodyPartGroup[]>([])
  const [editingMetaField, setEditingMetaField] = useState<MetaField>(null)
  const [exerciseNameDraft, setExerciseNameDraft] = useState('')
  const [exerciseNotesDraft, setExerciseNotesDraft] = useState('')
  const [stravaExerciseTypeDraft, setStravaExerciseTypeDraft] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteRequestId, setDeleteRequestId] = useState<string | null>(null)
  const [deleteCountdown, setDeleteCountdown] = useState(5)

  useEffect(() => {
    if (deleteRequestId !== exerciseId || deleteCountdown <= 0) return
    const timer = window.setTimeout(() => setDeleteCountdown((current) => current - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [deleteRequestId, exerciseId, deleteCountdown])

  const loadHistory = useCallback(async () => {
    if (!exerciseId) {
      setIsLoading(false)
      return
    }

    const ex = await getExercise(exerciseId, true)
    setExercise(ex ?? null)
    setExerciseNameDraft(ex?.name ?? '')
    setExerciseNotesDraft(ex?.notes ?? '')
    setStravaExerciseTypeDraft(ex?.stravaExerciseType ?? '')

    const groups = await listBodyPartGroups()
    setBodyPartGroups(groups)

    if (!ex) {
      setGroups([])
      setDrafts({})
      setIsLoading(false)
      return
    }

    const workoutExercises = (await listWorkoutExercises()).filter((entry) => entry.exerciseId === exerciseId)

    if (workoutExercises.length === 0) {
      setGroups([])
      setPersonalRecordsByGym(new Map([['all', calculatePersonalRecords([])]]))
      setPersonalRecordGroupKeyBySetId(new Map())
      setDrafts({})
      setIsLoading(false)
      return
    }

    const workoutExerciseIds = workoutExercises.map((we) => we.id!)
    const allSets = await listWorkoutSets(workoutExerciseIds)

    const workoutIds = Array.from(new Set(workoutExercises.map((we) => we.workoutId)))
    const workouts = (await listWorkouts()).filter((workout) => workoutIds.includes(workout.id!))
    const workoutById = new Map(workouts.map((workout) => [workout.id!, workout]))
    const gymIds = Array.from(
      new Set(workouts.map((workout) => workout.gymId).filter((gymId): gymId is string => Boolean(gymId))),
    )
    const gyms = gymIds.length > 0 ? (await listGyms()).filter((gym) => gymIds.includes(gym.id!)) : []
    const gymById = new Map(gyms.map((gym) => [gym.id!, gym.abbreviation]))
    const gymIdByWorkoutExerciseId = new Map(
      workoutExercises.map((workoutExercise) => [workoutExercise.id!, workoutById.get(workoutExercise.workoutId)?.gymId]),
    )
    const separateByGym = ex.machine === true
    setPersonalRecordsByGym(calculatePersonalRecordsByGym(allSets, gymIdByWorkoutExerciseId, separateByGym))
    setPersonalRecordGroupKeyBySetId(
      new Map(
        allSets.map((set) => [
          set.id!,
          getPersonalRecordGroupKey(gymIdByWorkoutExerciseId.get(set.workoutExerciseId), separateByGym),
        ]),
      ),
    )
    setPersonalRecordGymLabels(
      new Map([
        ['unknown', 'Unknown gym'],
        ...gyms.map((gym) => [String(gym.id), gym.name] as [string, string]),
      ]),
    )
    const workoutIdByWorkoutExerciseId = new Map(workoutExercises.map((we) => [we.id!, we.workoutId]))

    const setsByWorkoutId = new Map<string, WorkoutSet[]>()
    for (const set of allSets) {
      const workoutId = workoutIdByWorkoutExerciseId.get(set.workoutExerciseId)
      if (!workoutId) continue

      if (!setsByWorkoutId.has(workoutId)) {
        setsByWorkoutId.set(workoutId, [])
      }
      setsByWorkoutId.get(workoutId)!.push(set)
    }

    const grouped = Array.from(setsByWorkoutId.entries())
      .map(([workoutId, sets]) => ({
        workout: workoutById.get(workoutId),
        gymAbbreviation: resolveGymAbbreviation(workoutById.get(workoutId)?.gymId, gymById),
        sets: [...sets].sort((a, b) => {
          if (a.setNumber !== b.setNumber) return a.setNumber - b.setNumber
          return a.timestamp.getTime() - b.timestamp.getTime()
        }),
      }))
      .filter((group): group is WorkoutGroup => Boolean(group.workout))
      .sort((a, b) => b.workout.startTime.getTime() - a.workout.startTime.getTime())

    const nextDrafts: SetDraftMap = {}
    for (const group of grouped) {
      for (const set of group.sets) {
        if (!set.id) continue
        nextDrafts[set.id] = {
          weight: set.weight === undefined ? '' : String(set.weight),
          reps: set.reps === undefined ? '' : String(set.reps),
          distance: set.distanceMetres === undefined ? '' : String(set.distanceMetres),
          minutes: set.durationSeconds === undefined ? '' : String(Math.floor(set.durationSeconds / 60)),
          seconds: set.durationSeconds === undefined ? '' : String(set.durationSeconds % 60),
        }
      }
    }

    setGroups(grouped)
    setDrafts(nextDrafts)
    setIsLoading(false)
  }, [exerciseId])

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  function updateSetState(setId: string, patch: Partial<WorkoutSet>) {
    setGroups((prev) =>
      prev.map((group) => ({
        ...group,
        sets: group.sets.map((set) => (set.id === setId ? { ...set, ...patch } : set)),
      })),
    )
  }

  async function refreshPersonalRecords() {
    if (!exercise?.id) return
    const workoutExercises = (await listWorkoutExercises()).filter((entry) => entry.exerciseId === exercise.id)
    const sets = await listWorkoutSets(workoutExercises.map((entry) => entry.id!))
    const workouts = (await listWorkouts()).filter((workout) => workoutExercises.some((entry) => entry.workoutId === workout.id))
    const gymIdByWorkoutExerciseId = new Map(
      workoutExercises.map((entry) => [entry.id!, workouts.find((workout) => workout.id === entry.workoutId)?.gymId]),
    )
    setPersonalRecordsByGym(calculatePersonalRecordsByGym(
      sets,
      gymIdByWorkoutExerciseId,
      exercise.machine === true,
    ))
  }

  async function handleExerciseNameChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setExerciseNameDraft(value)

    const trimmed = value.trim()
    if (!exercise?.id || trimmed.length === 0) return

    await updateExercise(exercise.id, { name: trimmed })
    setExercise((prev) => (prev ? { ...prev, name: trimmed } : prev))
  }

  async function handleBodyPartGroupChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextGroupId = event.target.value
    if (!exercise?.id || !nextGroupId) return

    await updateExercise(exercise.id, { bodyPartGroupId: nextGroupId })
    setExercise((prev) => (prev ? { ...prev, bodyPartGroupId: nextGroupId } : prev))
  }

  async function handleExerciseNotesChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setExerciseNotesDraft(value)
    if (!exercise?.id) return

    await updateExercise(exercise.id, { notes: value })
    setExercise((prev) => (prev ? { ...prev, notes: value } : prev))
  }

  async function handleStravaExerciseTypeChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setStravaExerciseTypeDraft(value)
    if (!exercise?.id) return

    const stravaExerciseType = value.trim() || undefined
    await updateExercise(exercise.id, { stravaExerciseType })
    setExercise((prev) => (prev ? { ...prev, stravaExerciseType } : prev))
  }

  async function handleWeightChange(setId: string, event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setDrafts((prev) => ({
      ...prev,
      [setId]: { ...prev[setId], weight: value },
    }))

    const parsed = parseWeightInput(value)
    if (parsed === null) return
    await updateWorkoutSet(setId, { weight: parsed })
    updateSetState(setId, { weight: parsed })
    await refreshPersonalRecords()
  }

  async function handleRepsChange(setId: string, event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setDrafts((prev) => ({
      ...prev,
      [setId]: { ...prev[setId], reps: value },
    }))

    const parsed = parseRepsInput(value)
    if (parsed === null) return
    await updateWorkoutSet(setId, { reps: parsed })
    updateSetState(setId, { reps: parsed })
    await refreshPersonalRecords()
  }

  async function handleClassificationChange(setId: string, isWarmup: boolean) {
    setClassificationError(null)
    setIsSavingClassification(true)
    try {
      await updateWorkoutSet(setId, { isWarmup })
      updateSetState(setId, { isWarmup })
    } catch (error) {
      setClassificationError(error instanceof Error ? error.message : 'Could not save set type.')
    } finally {
      setIsSavingClassification(false)
    }
  }

  async function handleExtraChange(set: WorkoutSet, field: 'distance' | 'minutes' | 'seconds', value: string) {
    const draft = { ...drafts[set.id], [field]: value }
    setDrafts((previous) => ({ ...previous, [set.id]: draft }))
    const parsed = field === 'distance' ? parseWeightInput(value) : parseDuration(draft.minutes, draft.seconds)
    if (parsed === null || parsed === undefined || parsed <= 0) {
      setExtraSaveError(field === 'distance' ? 'Enter a positive distance in metres.' : 'Enter a positive duration with seconds from 0 to 59.')
      return
    }
    setExtraSaveError(null)
    setPendingExtraSaves((count) => count + 1)
    try {
      const patch = field === 'distance' ? { distanceMetres: parsed } : { durationSeconds: parsed }
      await updateWorkoutSet(set.id, patch)
      updateSetState(set.id, patch)
    } catch (error) {
      setExtraSaveError(error instanceof Error ? error.message : 'Could not save set.')
    } finally {
      setPendingExtraSaves((count) => count - 1)
    }
  }

  async function handleDeleteSet(set: WorkoutSet) {
    if (!set.id) return
    await deleteWorkoutSet(set.id)
    setEditingSetId(null)
    setExtraSaveError(null)

    const remaining = (await listWorkoutSets([set.workoutExerciseId])).sort((left, right) => left.setNumber - right.setNumber)
    const resequenced = remaining.map((entry, index) => ({
      ...entry,
      setNumber: index + 1,
    }))
    await resequenceWorkoutSets(resequenced.map((entry) => entry.id))

    await loadHistory()
  }

  async function handleDeleteExercise() {
    if (!exercise?.id || exercise.id !== exerciseId || deleteRequestId !== exerciseId || deleteCountdown > 0 || isDeleting) return
    setDeleteError(null)
    setIsDeleting(true)
    try {
      await deleteExercise(exercise.id)
      navigate(-1)
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete exercise.')
      setDeleteRequestId(null)
      setIsDeleting(false)
    }
  }

  async function handleCorrectExercise(workoutId: string, setId: string, exerciseId: string) {
    if (!exercise?.id || exerciseId === exercise.id) {
      return
    }
    const targetExercise = await getExercise(exerciseId)
    if (!targetExercise || targetExercise.type !== exercise.type) {
      setClassificationError('Sets can only be moved between exercises of the same type.')
      return
    }

    const set = (await listWorkoutSets()).find((entry) => entry.id === setId)
    if (!set) return
    const workoutExercises = await listWorkoutExercises([workoutId])
    const sourceWorkoutExercise = workoutExercises.find((workoutExercise) => workoutExercise.id === set.workoutExerciseId)
    if (!sourceWorkoutExercise) return

    let targetWorkoutExercise = workoutExercises.find((workoutExercise) => workoutExercise.exerciseId === exerciseId)
    if (!targetWorkoutExercise) {
      const order = Math.max(-1, ...workoutExercises.map((workoutExercise) => workoutExercise.order)) + 1
      targetWorkoutExercise = await createWorkoutExercise({ workoutId, exerciseId, order })
    }
    if (!targetWorkoutExercise) return

    await moveWorkoutSet(set.id!, targetWorkoutExercise.id!)

    await loadHistory()
  }

  const correction = location.state?.correction as SetCorrection | undefined
  useEffect(() => {
    if (isLoading || !correction?.targetExerciseId || correction.sourceExerciseId !== exerciseId) return

    navigate(location.pathname, { replace: true })
    void handleCorrectExercise(correction.workoutId, correction.setId, correction.targetExerciseId)
  }, [correction, exerciseId, isLoading, location.pathname, navigate]) // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) {
    return <div className="eh-loading">Loading…</div>
  }

  return (
    <div className="eh">
      <header className="eh-header">
        <button className="eh-back" onClick={() => navigate(-1)}>
          ←
        </button>
        <div className="eh-title-wrap">
          <p className="eh-subtitle">Exercise Details</p>
          {editingMetaField === 'name' ? (
            <input
              className="eh-title-input"
              value={exerciseNameDraft}
              onChange={(event) => void handleExerciseNameChange(event)}
              onBlur={() => setEditingMetaField(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  setEditingMetaField(null)
                }
              }}
              autoFocus
              aria-label="Exercise name"
            />
          ) : (
            <h1
              className="eh-title eh-clickable"
              onClick={() => setEditingMetaField('name')}
            >
              {exercise ? getExerciseDisplayName(exercise) : 'Unknown exercise'}
            </h1>
          )}
        </div>
        {exercise && !exercise.isDeleted && deleteRequestId !== exerciseId && (
          <button className="eh-delete-exercise" type="button" onClick={() => {
            setDeleteError(null)
            setDeleteCountdown(5)
            setDeleteRequestId(exercise.id)
          }}>
            Delete Exercise
          </button>
        )}
      </header>

      {deleteError && <p className="eh-delete-error" role="alert">{deleteError}</p>}
      {deleteRequestId === exerciseId && (
        <section className="eh-delete-confirmation" aria-label="Confirm exercise deletion">
          <p>Delete this exercise? Exercises with logged sets cannot be deleted.</p>
          <div className="eh-delete-confirmation-actions">
            <button className="eh-delete-exercise" type="button" disabled={deleteCountdown > 0 || isDeleting} onClick={() => void handleDeleteExercise()}>
              {isDeleting ? 'Deleting...' : deleteCountdown > 0 ? `Confirm Delete (${deleteCountdown})` : 'Confirm Delete'}
            </button>
            <button className="eh-delete-cancel" type="button" disabled={isDeleting} onClick={() => setDeleteRequestId(null)}>
              Cancel
            </button>
          </div>
        </section>
      )}
      <section className="eh-meta" aria-label="Exercise details">
        <label className="eh-meta-row">
          <span className="eh-meta-label">Exercise type</span>
          <select className="eh-meta-select" value={exercise?.type ?? 'standard'} onChange={(event) => {
            const type = event.target.value
            if (!exercise || (type !== 'standard' && type !== 'timed' && type !== 'distance')) return
            void updateExercise(exercise.id, { type }).then((updated) => {
              setExercise(updated)
              setClassificationError(null)
            }).catch((error: unknown) => setClassificationError(error instanceof Error ? error.message : 'Could not change exercise type.'))
          }}>
            <option value="standard">Standard</option>
            <option value="timed">Timed activity</option>
            <option value="distance">Distance</option>
          </select>
        </label>
        <div
          className={`eh-meta-row eh-inline-meta-row ${editingMetaField === 'bodyPartGroupId' ? 'is-editing' : ''}`}
          onClick={() => editingMetaField !== 'bodyPartGroupId' && setEditingMetaField('bodyPartGroupId')}
        >
          <span className="eh-meta-label">Body Parts</span>
          {editingMetaField === 'bodyPartGroupId' ? (
            <select
              className="eh-meta-select"
              value={exercise?.bodyPartGroupId ?? ''}
              onChange={(event) => void handleBodyPartGroupChange(event)}
              onBlur={() => setEditingMetaField(null)}
              autoFocus
              aria-label="Body part group"
            >
              {bodyPartGroups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="eh-meta-value">
              {bodyPartGroups.find((group) => group.id === exercise?.bodyPartGroupId)?.name ?? 'Unassigned'}
            </span>
          )}
        </div>

        <div
          className={`eh-meta-row ${editingMetaField === 'notes' ? 'is-editing' : ''}`}
          onClick={() => editingMetaField !== 'notes' && setEditingMetaField('notes')}
        >
          <span className="eh-meta-label">Note</span>
          {editingMetaField === 'notes' ? (
            <input
              className="eh-meta-input"
              value={exerciseNotesDraft}
              onChange={(event) => void handleExerciseNotesChange(event)}
              onBlur={() => setEditingMetaField(null)}
              autoFocus
              aria-label="Exercise note"
            />
          ) : exercise?.notes?.trim() ? (
            <span className="eh-meta-value">{exercise.notes}</span>
          ) : null}
        </div>

        <div
          className={`eh-meta-row eh-inline-meta-row eh-strava-meta-row ${editingMetaField === 'stravaExerciseType' ? 'is-editing' : ''}`}
          onClick={() => editingMetaField !== 'stravaExerciseType' && setEditingMetaField('stravaExerciseType')}
        >
          <span className="eh-meta-label">Strava</span>
          {editingMetaField === 'stravaExerciseType' ? (
            <input
              className="eh-meta-input"
              value={stravaExerciseTypeDraft}
              onChange={(event) => void handleStravaExerciseTypeChange(event)}
              onBlur={() => setEditingMetaField(null)}
              autoFocus
              aria-label="Strava exercise type"
              placeholder="e.g. BARBELL_BENCH_PRESS"
            />
          ) : exercise?.stravaExerciseType?.trim() ? (
            <span className="eh-meta-value">{exercise.stravaExerciseType}</span>
          ) : null}
        </div>

        <label className="eh-meta-row eh-machine-row">
          <span className="eh-meta-label">Machine</span>
          <span className="eh-meta-value eh-machine-value">
            <input
              type="checkbox"
              checked={exercise?.machine === true}
              onChange={(event) => {
                if (!exercise?.id) return
                const machine = event.target.checked
                void updateExercise(exercise.id, { machine })
                setExercise((previous) => (previous ? { ...previous, machine } : previous))
              }}
            />
            {exercise?.machine === true ? 'Yes' : 'No'}
          </span>
        </label>
      </section>

      {exercise?.type !== 'timed' && <section className="eh-records" aria-label="Current personal records">
        {[...personalRecordsByGym.entries()].map(([groupKey, personalRecords]) => (
          <div className="eh-record-group" key={groupKey}>
            {personalRecordsByGym.size > 1 && <h3>{personalRecordGymLabels.get(groupKey) ?? groupKey}</h3>}
            {personalRecords.maximumWeight && (
              <div className="eh-record-row">
                <span>Maximum Weight</span>
                <strong>{personalRecords.maximumWeight.weight} × {personalRecords.maximumWeight.reps}</strong>
              </div>
            )}
            {summarizePersonalRecords(personalRecords.maximumWeightByRepetitions).map(([repetitions, set]) => (
              <div className="eh-record-row" key={repetitions}>
                <span>{repetitions} {repetitions === 1 ? 'rep' : 'reps'}</span>
                <strong>{set.weight} kg</strong>
              </div>
            ))}
            {!personalRecords.maximumWeight && <p className="eh-empty">No records yet.</p>}
          </div>
        ))}
      </section>}

      <main className="eh-list">
        {classificationError && <p role="alert">{classificationError}</p>}
        {extraSaveError && <p role="alert">{extraSaveError}</p>}
        {groups.length === 0 ? (
          <p className="eh-empty">No previous sets found.</p>
        ) : (
          groups.map((group) => (
            <section key={group.workout.id} className="eh-workout">
              <h2>
                <span>{formatWorkoutDate(group.workout.startTime)}</span>
                <span className="eh-workout-gym">{group.gymAbbreviation}</span>
              </h2>
              {group.sets.map((set) => {
                const isEditing = Boolean(set.id && editingSetId === set.id)
                const draft = drafts[set.id]
                const draftDistance = draft ? parseWeightInput(draft.distance) : null
                const invalidExtra = exercise?.type === 'timed'
                  ? !draft || parseDuration(draft.minutes, draft.seconds) === undefined
                  : exercise?.type === 'distance' && (draftDistance === null || draftDistance <= 0)
                return (
                  <div
                    key={set.id}
                    className={`eh-row ${isEditing ? 'is-editing' : ''}`}
                    onClick={() => {
                      if (!isEditing && set.id && !extraSaveError && pendingExtraSaves === 0) setEditingSetId(set.id)
                    }}
                  >
                    {isEditing ? (
                      <>
                        <div className="eh-value-edit">
                          {exercise?.type !== 'timed' && <>
                          <input
                            className="eh-number-input"
                            inputMode="decimal"
                            autoFocus
                            value={set.id ? (drafts[set.id]?.weight ?? String(set.weight)) : String(set.weight)}
                            onChange={(event) => set.id && void handleWeightChange(set.id, event)}
                            aria-label="Weight in kilograms"
                          />
                          <span>×</span>
                          <input
                            className="eh-number-input"
                            inputMode="numeric"
                            value={set.id ? (drafts[set.id]?.reps ?? String(set.reps)) : String(set.reps)}
                            onChange={(event) => set.id && void handleRepsChange(set.id, event)}
                            aria-label="Repetitions"
                          />
                          </>}
                          {exercise?.type === 'distance' && <input
                            className="eh-number-input" inputMode="decimal" aria-label="Metres per repetition"
                            value={drafts[set.id]?.distance ?? String(set.distanceMetres ?? '')}
                            onChange={(event) => void handleExtraChange(set, 'distance', event.target.value)}
                          />}
                          {exercise?.type === 'timed' && <>
                            <input className="eh-number-input" inputMode="numeric" aria-label="Minutes"
                              value={drafts[set.id]?.minutes ?? ''} autoFocus
                              onChange={(event) => void handleExtraChange(set, 'minutes', event.target.value)} />
                            <span>:</span>
                            <input className="eh-number-input" inputMode="numeric" aria-label="Seconds"
                              value={drafts[set.id]?.seconds ?? ''} onChange={(event) => void handleExtraChange(set, 'seconds', event.target.value)} />
                          </>}
                          <SetClassification
                            isWarmup={set.isWarmup}
                            disabled={isSavingClassification}
                            onChange={(isWarmup) => void handleClassificationChange(set.id, isWarmup)}
                          />
                        </div>
                        <div className="eh-actions">
                          <button
                            className="eh-done"
                            disabled={invalidExtra || pendingExtraSaves > 0 || Boolean(extraSaveError)}
                            onClick={(event) => {
                              event.stopPropagation()
                              setEditingSetId(null)
                            }}
                            aria-label="Done editing set"
                          >
                            Done
                          </button>
                          <button
                            className="eh-correct-exercise"
                            type="button"
                            disabled={invalidExtra || pendingExtraSaves > 0 || Boolean(extraSaveError)}
                            onClick={(event) => {
                              event.stopPropagation()
                              navigate('/exercises', {
                                state: {
                                  correction: {
                                    sourceExerciseId: exercise!.id!,
                                    workoutId: group.workout.id!,
                                    setId: set.id!,
                                  } satisfies SetCorrection,
                                },
                              })
                            }}
                          >
                            Correct exercise
                          </button>
                          <button
                            className="eh-delete"
                            onClick={(event) => {
                              event.stopPropagation()
                              void handleDeleteSet(set)
                            }}
                            aria-label="Delete set"
                          >
                            Delete
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="eh-value-text">{formatSet(set, exercise?.type ?? 'standard')}{personalRecordsByGym.get(personalRecordGroupKeyBySetId.get(set.id!) ?? 'all')?.markedSetIds.has(set.id!) && <span className="pr-star" aria-label="Personal record"> ★</span>}</span>
                        <SetClassification isWarmup={set.isWarmup} />
                        <span className="eh-time">{formatSetTime(set.timestamp)}</span>
                      </>
                    )}
                  </div>
                )
              })}
            </section>
          ))
        )}
      </main>
    </div>
  )
}
