export interface Settings {
  syncCooldownSeconds: number
  workoutCommentOptions: string[]
  id: string
  isDeleted: boolean
  gymDetectionRadius: number // metres
  theme: 'dark'
}

export interface BodyPartGroup {
  id: string
  isDeleted: boolean
  name: string
}

export type ExerciseType = 'standard' | 'timed' | 'distance'

export interface Exercise {
  id: string
  isDeleted: boolean
  name: string
  bodyPartGroupId: string
  machine: boolean
  type: ExerciseType
  notes?: string
  stravaExerciseType?: string
}

export interface Gym {
  id: string
  isDeleted: boolean
  name: string
  abbreviation: string
  latitude: number
  longitude: number
}

export interface Workout {
  id: string
  isDeleted: boolean
  gymId?: string
  note?: string
  startTime: Date
  endTime?: Date
}

export interface WorkoutExercise {
  id: string
  isDeleted: boolean
  workoutId: string
  exerciseId: string
  order: number
  comment?: string
}

export interface WorkoutSet {
  id: string
  isDeleted: boolean
  workoutExerciseId: string
  setNumber: number
  weight?: number
  reps?: number
  durationSeconds?: number
  distanceMetres?: number
  isWarmup?: boolean
  timestamp: Date
}
