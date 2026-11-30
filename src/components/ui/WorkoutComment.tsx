import { useId, useState, type ReactNode } from 'react'
import './WorkoutComment.css'

interface Props {
  value?: string
  options: string[]
  onChange: (value: string | undefined) => Promise<void>
  disabled?: boolean
  children: (button: ReactNode) => ReactNode
}

export default function WorkoutComment({ value, options, onChange, disabled = false, children }: Props) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pickerId = useId()
  const label = value ? `Workout comment: ${value}` : 'No workout comment'

  async function change(value: string) {
    setSaving(true)
    setError('')
    try {
      await onChange(value || undefined)
      setOpen(false)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to save comment.')
    } finally {
      setSaving(false)
    }
  }

  const button = <button className={`workout-comment-button ${value ? 'has-comment' : ''}`} type="button"
      aria-label={`${label}. Change comment`} title={label} aria-expanded={open} aria-controls={pickerId}
      disabled={disabled || saving} onClick={() => setOpen(!open)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M10 3h4l-.5 12h-3zM10 18h4v4h-4z" fill="currentColor" />
      </svg>
    </button>

  return <>
    {children(button)}
    {open && <div id={pickerId} className="workout-comment-picker">
      <label>
        <span>Limitation</span>
        <select value={value ?? ''} disabled={saving} onChange={(event) => void change(event.target.value)}>
          <option value="">No comment</option>
          {value && !options.includes(value) && <option value={value} disabled>{value} (removed)</option>}
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </label>
      {error && <span role="alert">{error}</span>}
    </div>}
  </>
}
