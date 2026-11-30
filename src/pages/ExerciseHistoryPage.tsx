import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import type { Exercise, Workout, WorkoutExercise, WorkoutSet } from '../db/types'
import { getExercise, updateExercise } from '../data/exercises'
import { listGyms } from '../data/gyms'
import { getSettings } from '../data/settings'
import { getExerciseDisplayName } from '../lib/exerciseName'
import SetClassification from '../components/ui/SetClassification'
import WorkoutComment from '../components/ui/WorkoutComment'
import { DEFAULT_WORKOUT_COMMENTS } from '../features/workoutComments'
import { formatSet, parseDuration } from '../features/exerciseTypes'
import {
  createWorkoutExercise,
  deleteWorkoutSet,
  listWorkoutExercises,
  listWorkoutSets,
  listWorkouts,
  updateWorkoutSet,
  updateWorkoutExerciseComment,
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
  workoutExercise: WorkoutExercise
  gymAbbreviation: string
  sets: WorkoutSet[]
}

type SetDraftMap = Record<string, { weight: string; reps: string; distance: string; minutes: string; seconds: string }>
type MetaField = 'name' | 'notes' | null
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
  const [commentOptions, setCommentOptions] = useState<string[]>([...DEFAULT_WORKOUT_COMMENTS])
  const [historyLoadError, setHistoryLoadError] = useState('')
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
  const [editingMetaField, setEditingMetaField] = useState<MetaField>(null)
  const [exerciseNameDraft, setExerciseNameDraft] = useState('')
  const [exerciseNotesDraft, setExerciseNotesDraft] = useState('')

  const loadHistory = useCallback(async () => {
    if (!exerciseId) {
      setIsLoading(false)
      return
    }

    const [ex, settings] = await Promise.all([getExercise(exerciseId, true), getSettings()])
    setCommentOptions(settings?.workoutCommentOptions ?? [...DEFAULT_WORKOUT_COMMENTS])
    setExercise(ex ?? null)
    setExerciseNameDraft(ex?.name ?? '')
    setExerciseNotesDraft(ex?.notes ?? '')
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
        workoutExercise: workoutExercises.find((entry) => entry.workoutId === workoutId),
        gymAbbreviation: resolveGymAbbreviation(workoutById.get(workoutId)?.gymId, gymById),
        sets: [...sets].sort((a, b) => {
          if (a.setNumber !== b.setNumber) return a.setNumber - b.setNumber
          return a.timestamp.getTime() - b.timestamp.getTime()
        }),
      }))
      .filter((group): group is WorkoutGroup => Boolean(group.workout && group.workoutExercise))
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
    void loadHistory().catch((failure: unknown) => {
      setHistoryLoadError(failure instanceof Error ? failure.message : 'Unable to load exercise history.')
      setIsLoading(false)
    })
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

  async function handleExerciseNotesChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setExerciseNotesDraft(value)
    if (!exercise?.id) return

    await updateExercise(exercise.id, { notes: value })
    setExercise((prev) => (prev ? { ...prev, notes: value } : prev))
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
        {exercise && !exercise.isDeleted && (
          <button className="eh-settings" type="button" aria-label="Exercise settings" onClick={() => navigate(`/exercises/${exercise.id}/settings`, { state: { fromDetails: true } })}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="6" />
              <circle cx="12" cy="12" r="2" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" />
            </svg>
          </button>
        )}
      </header>

      <section className="eh-meta" aria-label="Exercise details">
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
        {historyLoadError && <p role="alert">{historyLoadError}</p>}
        {classificationError && <p role="alert">{classificationError}</p>}
        {extraSaveError && <p role="alert">{extraSaveError}</p>}
        {groups.length === 0 ? (
          <p className="eh-empty">No previous sets found.</p>
        ) : (
          groups.map((group) => (
            <section key={group.workout.id} className="eh-workout">
              <WorkoutComment value={group.workoutExercise.comment} options={commentOptions}
                onChange={async (value) => {
                  const updated = await updateWorkoutExerciseComment(group.workoutExercise.id, value)
                  setGroups((previous) => previous.map((item) => item.workoutExercise.id === updated.id
                    ? { ...item, workoutExercise: updated } : item))
                }}>
                {(commentButton) => <h2>
                <span>{formatWorkoutDate(group.workout.startTime)}</span>
                {commentButton}
                <span className="eh-workout-gym">{group.gymAbbreviation}</span>
                </h2>}
              </WorkoutComment>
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
