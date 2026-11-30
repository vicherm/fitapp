import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DEFAULT_SYNC_COOLDOWN, getSettings, updateSettings } from '../data/settings'
import { supabase } from '../lib/supabase'
import { DEFAULT_WORKOUT_COMMENTS, STRENGTH_LIMIT } from '../features/workoutComments'
import './SettingsPage.css'

const DEFAULT_RADIUS = 200

export default function SettingsPage() {
  const [radius, setRadius] = useState(String(DEFAULT_RADIUS))
  const [cooldown, setCooldown] = useState(String(DEFAULT_SYNC_COOLDOWN))
  const [commentOptions, setCommentOptions] = useState<string[]>([...DEFAULT_WORKOUT_COMMENTS])
  const [newComment, setNewComment] = useState('')
  const [isAddingComment, setIsAddingComment] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [accountEmail, setAccountEmail] = useState('')
  const [accountError, setAccountError] = useState('')

  useEffect(() => {
    void getSettings().then((savedSettings) => {
      if (!savedSettings) return
      setRadius(String(savedSettings.gymDetectionRadius))
      setCooldown(String(savedSettings.syncCooldownSeconds))
      setCommentOptions(savedSettings.workoutCommentOptions)
    }).catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'Unable to load settings.'))

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      setAccountEmail(data.session?.user.email ?? '')
      if (sessionError) setAccountError(sessionError.message)
    })
  }, [])

  async function signOut() {
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) setAccountError(signOutError.message)
  }

  async function saveSettings() {
    const parsedRadius = Number(radius)
    if (!Number.isInteger(parsedRadius) || parsedRadius <= 0) {
      setError('Detection radius must be a positive whole number of metres')
      setMessage('')
      return
    }

    const parsedCooldown = Number(cooldown)
    if (!cooldown.trim() || !Number.isInteger(parsedCooldown) || parsedCooldown < 0 || parsedCooldown > 2147483647) {
      setError('Sync cooldown must be a whole number from 0 to 2147483647 seconds.')
      setMessage('')
      return
    }
    try {
      await updateSettings({ gymDetectionRadius: parsedRadius, syncCooldownSeconds: parsedCooldown, theme: 'dark', workoutCommentOptions: commentOptions })
      setError('')
      setMessage('Settings saved.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to save settings.')
      setMessage('')
    }
  }

  function addComment() {
    const option = newComment.trim()
    if (!option || commentOptions.some((existing) => existing.toLowerCase() === option.toLowerCase())) {
      setError('Comment options must be non-empty and unique.')
      setMessage('')
      return
    }
    setCommentOptions([...commentOptions, option])
    setNewComment('')
    setIsAddingComment(false)
    setError('')
    setMessage('')
  }

  return (
    <main className="settings-page">
      <header className="settings-header">
        <Link className="settings-back" to="/more" aria-label="Back to More">
          ←
        </Link>
        <h1>Settings</h1>
      </header>

      <section className="settings-card" aria-label="Gym detection settings">
        <label className="settings-label">
          Global gym detection radius
          <span className="settings-field-row">
            <input
              className="settings-input"
              type="number"
              min="1"
              step="1"
              value={radius}
              onChange={(event) => setRadius(event.target.value)}
              aria-label="Global gym detection radius in metres"
            />
            <span>metres</span>
          </span>
        </label>
        <label className="settings-label settings-cooldown">
          Automatic sync cooldown
          <span className="settings-field-row">
            <input className="settings-input" type="number" min="0" max="2147483647" step="1"
              value={cooldown} onChange={(event) => setCooldown(event.target.value)}
              aria-label="Automatic sync cooldown in seconds" />
            <span>seconds</span>
          </span>
        </label>
        <div className="settings-comment-options">
          <div className="settings-comment-heading">
            <span className="settings-label">Workout comment options</span>
            <button className="settings-comment-icon" type="button" aria-label="Add workout comment option"
              aria-expanded={isAddingComment} aria-controls="settings-comment-add"
              onClick={() => setIsAddingComment(!isAddingComment)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <ul>
            {commentOptions.map((option) => <li key={option}>
              <span>{option}</span>
              {option !== STRENGTH_LIMIT && <button className="settings-comment-icon" type="button" onClick={() => {
                setCommentOptions(commentOptions.filter((item) => item !== option))
                setMessage('')
              }} aria-label={`Remove ${option}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>}
            </li>)}
          </ul>
          {isAddingComment && <form id="settings-comment-add" className="settings-comment-add"
            onSubmit={(event) => { event.preventDefault(); addComment() }}>
            <input className="settings-input" value={newComment} onChange={(event) => setNewComment(event.target.value)}
              aria-label="New workout comment option" autoFocus />
            <button type="submit">Add</button>
          </form>}
        </div>
        <button className="settings-save" onClick={() => void saveSettings()}>
          Save Settings
        </button>
        {error && <p className="settings-error">{error}</p>}
        {message && <p className="settings-message">{message}</p>}
      </section>

      <section className="settings-card settings-account" aria-label="Account settings">
        <div>
          <h2>Google Account</h2>
          {accountEmail && <p>{accountEmail}</p>}
        </div>
        <button className="settings-sign-out" type="button" onClick={() => void signOut()}>
          Sign Out
        </button>
        {accountError && <p className="settings-error" role="alert">{accountError}</p>}
      </section>
    </main>
  )
}
