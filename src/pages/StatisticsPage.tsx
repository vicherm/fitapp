import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listGyms } from '../data/gyms'
import { listWorkoutExercises, listWorkoutSets, listWorkouts } from '../data/workouts'
import { calculateStatistics, getActiveHours, type Statistics } from '../features/statistics'
import './StatisticsPage.css'

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return remainingMinutes === 0 ? `${hours}h` : `${hours}h ${remainingMinutes}m`
}

function formatAverageDuration(minutes: number): string {
  return formatDuration(Math.round(minutes))
}

function formatAverageTimePerSet(seconds: number): string {
  const roundedSeconds = Math.round(seconds)
  if (roundedSeconds < 60) return `${roundedSeconds}s`

  const minutes = Math.floor(roundedSeconds / 60)
  const remainingSeconds = roundedSeconds % 60
  if (minutes < 60) {
    return remainingSeconds === 0 ? `${minutes}m` : `${minutes}m ${remainingSeconds}s`
  }

  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return remainingMinutes === 0
    ? `${hours}h`
    : `${hours}h ${remainingMinutes}m`
}

async function loadStatistics(): Promise<Statistics> {
  const [workouts, gyms, workoutExercises, workoutSets] = await Promise.all([
    listWorkouts(),
    listGyms(),
    listWorkoutExercises(),
    listWorkoutSets(),
  ])

  return calculateStatistics(workouts, gyms, workoutExercises, workoutSets)
}

function StatisticsBarChart({ items, hourly = false }: {
  items: { label: string; shortLabel: string; count: number }[]
  hourly?: boolean
}) {
  const maxCount = Math.max(...items.map(({ count }) => count))

  return (
    <ol
      className={`statistics-chart${hourly ? ' statistics-chart-hourly' : ''}`}
      style={hourly ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined}
    >
      {items.map(({ label, shortLabel, count }) => (
        <li className="statistics-chart-item" key={label} aria-label={`${label}: ${count} workouts`}>
          <span
            className="statistics-chart-count"
            style={hourly ? { fontSize: `min(0.8rem, ${150 / String(count).length}cqw)` } : undefined}
            aria-hidden="true"
          >{count}</span>
          <span className="statistics-chart-track" aria-hidden="true">
            <span
              className="statistics-chart-bar"
              style={{ height: `${maxCount === 0 ? 0 : count / maxCount * 100}%` }}
            />
          </span>
          <span className="statistics-chart-label" aria-hidden="true">{shortLabel}</span>
        </li>
      ))}
    </ol>
  )
}

export default function StatisticsPage() {
  const [statistics, setStatistics] = useState<Statistics | null>(null)

  useEffect(() => {
    void loadStatistics().then(setStatistics)
  }, [])

  if (!statistics) return <main className="statistics-page">Loading...</main>

  const activeHours = getActiveHours(statistics.workoutsByHour)

  return (
    <main className="statistics-page">
      <header className="statistics-header">
        <Link className="statistics-back" to="/home" aria-label="Back to Home">
          ←
        </Link>
        <h1>Statistics</h1>
      </header>

      <section className="statistics-metrics" aria-label="Workout statistics">
        <article className="statistics-metric">
          <span>Average workouts / week</span>
          <strong>{statistics.averageWorkoutsPerWeek.toFixed(1)}</strong>
        </article>
        <article className="statistics-metric">
          <span>Total workouts</span>
          <strong>{statistics.workoutCount}</strong>
        </article>
        <article className="statistics-metric">
          <span>Average sets / workout</span>
          <strong>{statistics.averageSetsPerWorkout.toFixed(1)}</strong>
        </article>
        <article className="statistics-metric">
          <span>Average time / set</span>
          <strong>{formatAverageTimePerSet(statistics.averageTimePerSetSeconds)}</strong>
        </article>
        <article className="statistics-metric">
          <span>Average workout duration</span>
          <strong>{formatAverageDuration(statistics.averageDurationMinutes)}</strong>
        </article>
      </section>

      <section className="statistics-weekdays" aria-labelledby="statistics-weekdays-title">
        <h2 id="statistics-weekdays-title">Workouts by day of week</h2>
        <StatisticsBarChart items={statistics.workoutsByWeekday.map(({ day, count }) => ({
          label: day, shortLabel: day.slice(0, 3), count,
        }))} />
      </section>

      <section className="statistics-hours" aria-labelledby="statistics-hours-title">
        <h2 id="statistics-hours-title">Workouts by start hour</h2>
        {activeHours.length === 0 ? (
          <p className="statistics-empty">No valid workout times recorded yet.</p>
        ) : (
          <StatisticsBarChart hourly items={activeHours.map(({ count, hour }) => {
            const label = String(hour).padStart(2, '0')
            return { label: `${label}:00–${label}:59`, shortLabel: label, count }
          })} />
        )}
      </section>

      <section className="statistics-gyms" aria-labelledby="statistics-gyms-title">
        <h2 id="statistics-gyms-title">Top gyms</h2>
        {statistics.topGyms.length === 0 ? (
          <p className="statistics-empty">No gym data recorded yet.</p>
        ) : (
          <div className="statistics-gym-scroll-container">
            <ol className="statistics-gym-list">
              {statistics.topGyms.map(({ gym, workoutCount }) => (
                <li className="statistics-gym" key={gym.id}>
                  <span className="statistics-gym-name">
                    <strong>{gym.abbreviation}</strong>
                    {gym.name}
                  </span>
                  <span className="statistics-gym-stats">
                    <span className="statistics-gym-count">{workoutCount}</span>
                    <span className="statistics-gym-share">
                      {Math.round((workoutCount / statistics.workoutCount) * 100)}%
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>
    </main>
  )
}
