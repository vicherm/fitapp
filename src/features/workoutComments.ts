export const STRENGTH_LIMIT = 'Strength limit'
export const DEFAULT_WORKOUT_COMMENTS = [STRENGTH_LIMIT, 'Core/lower back', 'Grip', 'Joint concerns']

export function validateWorkoutCommentOptions(options: string[]): void {
  if (!Array.isArray(options) || !options.includes(STRENGTH_LIMIT)
    || options.some((option) => typeof option !== 'string' || !option.trim() || option !== option.trim())
    || new Set(options.map((option) => option.toLowerCase())).size !== options.length) {
    throw new Error('Comment options must be unique, non-empty, and include Strength limit.')
  }
}
