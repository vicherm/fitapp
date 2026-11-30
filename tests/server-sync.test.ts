import { PGlite } from '@electric-sql/pglite'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { emptyServerSnapshot, type PullResponse } from '../src/db/sync'
import type { ServerSnapshot } from '../src/db/local'

let pg: PGlite
const userId = crypto.randomUUID()
const otherId = crypto.randomUUID()
const metadata = () => ({
  id: crypto.randomUUID(), user_id: userId, is_deleted: false,
  created_at: '2026-10-01T00:00:00.000Z', updated_at: '2026-10-01T00:00:00.000Z',
})

async function push(changes: ServerSnapshot): Promise<ServerSnapshot> {
  const result = await pg.query<{ snapshot: ServerSnapshot }>('select public.push_local_changes($1::jsonb) as snapshot', [JSON.stringify(changes)])
  return result.rows[0].snapshot
}

async function pull(cursor: string | null = null): Promise<PullResponse> {
  const result = await pg.query<{ response: PullResponse }>('select public.pull_local_changes($1) as response', [cursor])
  return result.rows[0].response
}

beforeAll(async () => {
  pg = new PGlite()
  await pg.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select current_setting('request.jwt.claims', true)::jsonb $$;
    grant usage on schema auth to authenticated;
    grant execute on all functions in schema auth to authenticated;
  `)
  const directory = resolve('supabase', 'migrations')
  for (const file of (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort()) {
    if (file.startsWith('202610310010')) {
      await pg.query('insert into auth.users (id, email, raw_app_meta_data) values ($1, $2, $3), ($4, $5, $3)', [
        userId, 'miroslav.vicher@gmail.com', JSON.stringify({ provider: 'google' }), otherId, 'other@example.com',
      ])
      await pg.query('insert into public.body_part_groups (user_id, name) values ($1, $2), ($3, $4)', [
        userId, 'Pre-existing group', otherId, 'Other owner group',
      ])
    }
    await pg.exec(await readFile(resolve(directory, file), 'utf8'))
  }
  await pg.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)", [
    userId, JSON.stringify({ email: 'miroslav.vicher@gmail.com', app_metadata: { provider: 'google' } }),
  ])
  await pg.exec('set role authenticated')
}, 60000)

afterAll(async () => { await pg?.close() })

describe('actual PostgreSQL sync migrations', () => {
  it('supports full then empty incremental Pulls with a server-issued cursor', async () => {
    const initial = await pull()
    expect(initial.data.settings).toHaveLength(1)
    expect(initial.data.settings[0].sync_cooldown_seconds).toBe(3600)
    expect(initial.cursor).toBe('0')
    expect(initial.data.body_part_groups.map((row) => row.name)).toEqual(['Pre-existing group'])
    expect(initial.cursor).toMatch(/^\d+$/)
    const next = await pull(initial.cursor)
    expect(next.cursor).toBe(initial.cursor)
    expect(Object.values(next.data).flat()).toHaveLength(0)
    expect(initial.data.settings[0]).not.toHaveProperty('server_revision')
  })

  it('rejects the conversion when the named exercise is absent', async () => {
    const script = await readFile(resolve('scripts', 'convert-farmers-carry-distance.sql'), 'utf8')
    await pg.exec('reset role')
    try {
      await expect(pg.exec(script)).rejects.toThrow('Expected exactly one active')
      await pg.exec('rollback')
    } finally {
      await pg.exec('set role authenticated')
    }
  })

  it('converts Farmer’s carry once and makes all sets available for incremental Pull', async () => {
    const changes = emptyServerSnapshot()
    const group = { ...metadata(), name: 'Carry conversion group' }
    const exercise = { ...metadata(), name: 'Farmer’s carry', body_part_group_id: group.id, machine: false, notes: null, strava_exercise_type: null }
    const other = { ...exercise, ...metadata(), name: 'Another carry' }
    const workout = { ...metadata(), start_time: '2026-10-01T09:00:00Z', end_time: null, gym_id: null, note: null }
    const entry = { ...metadata(), workout_id: workout.id, exercise_id: exercise.id, exercise_order: 0 }
    const otherEntry = { ...metadata(), workout_id: workout.id, exercise_id: other.id, exercise_order: 1 }
    const set = { ...metadata(), workout_exercise_id: entry.id, set_number: 1, reps: 2, weight: 20, performed_at: '2026-10-01T09:10:00Z' }
    const deletedSet = { ...set, ...metadata(), set_number: 2, is_deleted: true }
    const otherSet = { ...set, ...metadata(), workout_exercise_id: otherEntry.id }
    changes.body_part_groups = [group]
    changes.exercises = [exercise, other]
    changes.workouts = [workout]
    changes.workout_exercises = [entry, otherEntry]
    changes.workout_sets = [set, deletedSet, otherSet]
    await push(changes)
    const cursor = (await pull()).cursor
    const script = await readFile(resolve('scripts', 'convert-farmers-carry-distance.sql'), 'utf8')
    await pg.exec('reset role')
    try {
      await pg.exec(script)
      await expect(pg.exec(script)).rejects.toThrow('already have been converted')
      await pg.exec('rollback')
      await expect(pg.query('update public.exercises set exercise_type = $1 where id = $2', ['distance', other.id])).rejects.toThrow('cannot be changed')
    } finally {
      await pg.exec('set role authenticated')
    }
    const delta = await pull(cursor)
    expect(delta.data.exercises).toEqual([expect.objectContaining({ id: exercise.id, exercise_type: 'distance' })])
    expect(delta.data.workout_sets).toHaveLength(2)
    expect(delta.data.workout_sets).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: set.id, weight: 20, reps: 2, distance_metres: 25 }),
      expect.objectContaining({ id: deletedSet.id, is_deleted: true, distance_metres: 25 }),
    ]))
    expect(delta.data.workout_sets.some((row) => row.id === otherSet.id)).toBe(false)
  })

  it('enforces exercise type and typed set shapes atomically', async () => {
    const changes = emptyServerSnapshot()
    const group = { ...metadata(), name: 'Typed exercise group' }
    const standard = { ...metadata(), name: 'Typed standard', body_part_group_id: group.id, machine: false, notes: null, strava_exercise_type: null }
    const timed = { ...standard, ...metadata(), name: 'Typed timed', exercise_type: 'timed' as const }
    const distance = { ...standard, ...metadata(), name: 'Typed distance', exercise_type: 'distance' as const }
    const workout = { ...metadata(), start_time: '2026-10-01T09:00:00Z', end_time: null, gym_id: null, note: null }
    const entry = { ...metadata(), workout_id: workout.id, exercise_id: timed.id, exercise_order: 0 }
    const set = { ...metadata(), workout_exercise_id: entry.id, set_number: 1, reps: null, weight: null, duration_seconds: 65, distance_metres: null, performed_at: '2026-10-01T09:10:00Z' }
    changes.body_part_groups = [group]
    changes.exercises = [standard, timed, distance]
    changes.workouts = [workout]
    changes.workout_exercises = [entry]
    changes.workout_sets = [set]
    const result = await push(changes)
    expect(result.exercises.find((row) => row.id === standard.id)?.exercise_type).toBe('standard')
    expect(result.workout_sets[0].duration_seconds).toBe(65)

    await expect(pg.query('update public.workout_exercises set exercise_id = $1 where id = $2', [distance.id, entry.id])).rejects.toThrow('Invalid workout set')
    await expect(pg.query('update public.exercises set exercise_type = $1 where id = $2', ['standard', timed.id])).rejects.toThrow('cannot be changed')
    await expect(pg.query('update public.workout_sets set duration_seconds = null where id = $1', [set.id])).rejects.toThrow('Invalid workout set')
    expect((await pg.query<{ duration_seconds: number }>('select duration_seconds from public.workout_sets where id = $1', [set.id])).rows[0].duration_seconds).toBe(65)
  })

  it('syncs classified and legacy unclassified workout sets', async () => {
    const changes = emptyServerSnapshot()
    const group = { ...metadata(), name: 'Classification group' }
    const exercise = { ...metadata(), name: 'Classification exercise', body_part_group_id: group.id,
      machine: false, notes: null, strava_exercise_type: null }
    const workout = { ...metadata(), start_time: '2026-10-01T09:00:00Z', end_time: null, gym_id: null, note: null }
    const entry = { ...metadata(), workout_id: workout.id, exercise_id: exercise.id, exercise_order: 0 }
    const legacy = { ...metadata(), workout_exercise_id: entry.id, set_number: 1, reps: 8, weight: 50,
      performed_at: '2026-10-01T09:10:00Z', is_warmup: null }
    const working = { ...legacy, ...metadata(), set_number: 2, is_warmup: false }
    changes.body_part_groups = [group]
    changes.exercises = [exercise]
    changes.workouts = [workout]
    changes.workout_exercises = [entry]
    changes.workout_sets = [legacy, working]
    const saved = await push(changes)
    expect(saved.workout_sets.find((set) => set.id === legacy.id)?.is_warmup).toBeNull()
    expect(saved.workout_sets.find((set) => set.id === working.id)?.is_warmup).toBe(false)
    const before = await pull()
    changes.body_part_groups = []
    changes.exercises = []
    changes.workouts = []
    changes.workout_exercises = []
    changes.workout_sets = [{ ...working, is_warmup: true, updated_at: '2026-10-02T00:00:00Z' }]
    await push(changes)
    const delta = await pull(before.cursor)
    expect(delta.data.workout_sets.find((set) => set.id === working.id)?.is_warmup).toBe(true)
  })

  it('replicates cooldown settings with validation and revisions', async () => {
    const initial = await pull()
    const settings = initial.data.settings[0]
    const changed = { ...emptyServerSnapshot(), settings: [{ ...settings, sync_cooldown_seconds: 120,
      updated_at: '2090-01-01T00:00:00Z' }] }
    await push(changed)
    const delta = await pull(initial.cursor)
    expect(delta.data.settings[0].sync_cooldown_seconds).toBe(120)
    changed.settings[0] = { ...changed.settings[0], sync_cooldown_seconds: -1, updated_at: '2091-01-01T00:00:00Z' }
    await expect(push(changed)).rejects.toThrow('check constraint')
    expect((await pull()).data.settings[0].sync_cooldown_seconds).toBe(120)
  })
  it('returns late uploads with old client timestamps and subsequent tombstones', async () => {
    const initial = await pull()
    const group = { ...metadata(), name: 'Late upload', updated_at: '2000-01-01T00:00:00Z' }
    const changes = { ...emptyServerSnapshot(), body_part_groups: [group] }
    await push(changes)
    const next = await pull(initial.cursor)
    expect(next.data.body_part_groups).toHaveLength(1)
    expect(next.data.body_part_groups[0]).toMatchObject({ id: group.id, name: 'Late upload' })
    expect(BigInt(next.cursor)).toBeGreaterThan(BigInt(initial.cursor))
    changes.body_part_groups[0] = { ...group, is_deleted: true, updated_at: '2000-01-02T00:00:00Z' }
    await push(changes)
    const deleted = await pull(next.cursor)
    expect(deleted.data.body_part_groups).toHaveLength(1)
    expect(deleted.data.body_part_groups[0].is_deleted).toBe(true)
    expect(Object.values((await pull(deleted.cursor)).data).flat()).toHaveLength(0)
  })

  it('does not advance revisions on rejected pushes and tracks direct server writes', async () => {
    const initial = await pull()
    const group = { ...metadata(), name: 'Cursor rollback' }
    await expect(push({ ...emptyServerSnapshot(), body_part_groups: [group, { ...metadata(), name: group.name }] })).rejects.toThrow('unique')
    expect((await pull(initial.cursor)).cursor).toBe(initial.cursor)
    await pg.query('insert into public.body_part_groups (id, name) values ($1, $2)', [group.id, group.name])
    const inserted = await pull(initial.cursor)
    expect(inserted.data.body_part_groups[0].id).toBe(group.id)
    await pg.query('update public.body_part_groups set name = $2 where id = $1', [group.id, 'Direct change'])
    expect((await pull(inserted.cursor)).data.body_part_groups[0].name).toBe('Direct change')
    await expect(pull('-1')).rejects.toThrow('Invalid Pull cursor')
    await expect(pull('9223372036854775807')).rejects.toThrow('ahead')
  })

  it('applies all migrations and preserves timestamps with authenticated RPCs', async () => {
    const changes = emptyServerSnapshot()
    const group = { ...metadata(), name: 'Server test back' }
    changes.body_part_groups = [group]
    expect((await push(changes)).body_part_groups[0].updated_at).toContain('2026-10-01')
    changes.body_part_groups[0] = { ...group, name: 'Server test new', updated_at: '2026-10-02T00:00:00.123456Z' }
    const accepted = (await push(changes)).body_part_groups[0]
    expect(accepted.name).toBe('Server test new')
    expect(accepted.updated_at).toContain('.123456')
    changes.body_part_groups[0] = { ...group, name: 'Stale edit' }
    expect((await push(changes)).body_part_groups[0].name).toBe('Server test new')
    changes.body_part_groups[0] = { ...accepted, name: 'Tie edit' }
    expect((await push(changes)).body_part_groups[0].name).toBe('Server test new')
  })

  it('inserts dependencies and new tombstones in one batch, then cascaded tombstones explicitly', async () => {
    const changes = emptyServerSnapshot()
    const group = { ...metadata(), name: 'Tree group' }
    const exercise = { ...metadata(), name: 'Tree row', body_part_group_id: group.id, machine: false, notes: null, strava_exercise_type: null }
    const workout = { ...metadata(), start_time: '2026-10-01T09:00:00Z', end_time: null, gym_id: null, note: null }
    const entry = { ...metadata(), workout_id: workout.id, exercise_id: exercise.id, exercise_order: 0 }
    const set = { ...metadata(), workout_exercise_id: entry.id, set_number: 1, reps: 8, weight: 50, performed_at: '2026-10-01T09:10:00Z', is_deleted: true }
    changes.body_part_groups = [group]
    changes.exercises = [exercise]
    changes.workouts = [workout]
    changes.workout_exercises = [entry]
    changes.workout_sets = [set]
    expect((await push(changes)).workout_sets[0].is_deleted).toBe(true)
    changes.workouts = [{ ...workout, is_deleted: true, updated_at: '2026-10-02T00:00:00Z' }]
    changes.workout_exercises = [{ ...entry, is_deleted: true, updated_at: '2026-10-02T00:00:00Z' }]
    changes.workout_sets = []
    expect((await push(changes)).workout_exercises[0].updated_at).toContain('2026-10-02')
  })

  it('releases unique keys for replacements and transactional swaps', async () => {
    const changes = emptyServerSnapshot()
    const a = { ...metadata(), name: 'Swap A' }
    const b = { ...metadata(), name: 'Swap B' }
    changes.body_part_groups = [a, b]
    await push(changes)
    changes.body_part_groups = [
      { ...a, name: b.name, updated_at: '2026-10-02T00:00:00Z' },
      { ...b, name: a.name, updated_at: '2026-10-02T00:00:00Z' },
    ]
    expect((await push(changes)).body_part_groups.map((row) => row.name).sort()).toEqual(['Swap A', 'Swap B'])
    changes.body_part_groups = [
      { ...changes.body_part_groups[0], is_deleted: true, updated_at: '2026-10-03T00:00:00Z' },
      { ...metadata(), name: 'Swap B' },
    ]
    expect((await push(changes)).body_part_groups.filter((row) => !row.is_deleted)).toHaveLength(1)
  })

  it('rolls all changes back on unique or foreign-key failure', async () => {
    const changes = emptyServerSnapshot()
    const group = { ...metadata(), name: 'Rollback group' }
    changes.body_part_groups = [group, { ...metadata(), name: group.name }]
    await expect(push(changes)).rejects.toThrow('unique')
    const count = await pg.query<{ count: number }>('select count(*)::int as count from public.body_part_groups where id = $1', [group.id])
    expect(count.rows[0].count).toBe(0)
    changes.body_part_groups = [group]
    changes.exercises = [{ ...metadata(), name: 'Invalid parent', body_part_group_id: crypto.randomUUID(), machine: false, notes: null, strava_exercise_type: null }]
    await expect(push(changes)).rejects.toThrow('foreign key')
    expect((await pg.query<{ count: number }>('select count(*)::int as count from public.body_part_groups where id = $1', [group.id])).rows[0].count).toBe(0)
  })

  it('rejects conflicting parent deletion and preserves ordinary server timestamp/cascade triggers', async () => {
    const changes = emptyServerSnapshot()
    const group = { ...metadata(), name: 'Cascade group' }
    const exercise = { ...metadata(), name: 'Cascade exercise', body_part_group_id: group.id, machine: false, notes: null, strava_exercise_type: null }
    const workout = { ...metadata(), start_time: '2026-10-01T09:00:00Z', end_time: null, gym_id: null, note: null }
    const entry = { ...metadata(), workout_id: workout.id, exercise_id: exercise.id, exercise_order: 0 }
    changes.body_part_groups = [group]
    changes.exercises = [exercise]
    changes.workouts = [workout]
    changes.workout_exercises = [entry]
    await push(changes)
    changes.workouts = [{ ...workout, is_deleted: true, updated_at: '2026-10-02T00:00:00Z' }]
    changes.workout_exercises = []
    await expect(push(changes)).rejects.toThrow('parent and child')
    expect((await pg.query<{ is_deleted: boolean }>('select is_deleted from public.workouts where id = $1', [workout.id])).rows[0].is_deleted).toBe(false)
    const beforeDelete = await pull()
    await pg.query('update public.workouts set is_deleted = true where id = $1', [workout.id])
    const result = await pg.query<{ is_deleted: boolean; updated_at: string }>('select is_deleted, updated_at::text from public.workout_exercises where id = $1', [entry.id])
    expect(result.rows[0].is_deleted).toBe(true)
    expect(result.rows[0].updated_at).not.toContain('2026-10-01')
    const delta = await pull(beforeDelete.cursor)
    expect(delta.data.workouts).toHaveLength(1)
    expect(delta.data.workout_exercises).toHaveLength(1)
    expect(delta.data.workout_exercises[0].is_deleted).toBe(true)
  })

  it('rejects other owners and signed-in disallowed accounts', async () => {
    const changes = emptyServerSnapshot()
    changes.body_part_groups = [{ ...metadata(), user_id: otherId, name: 'Wrong owner' }]
    await expect(push(changes)).rejects.toThrow('ownership')
    await pg.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ email: 'other@example.com', app_metadata: { provider: 'google' } })])
    await expect(pg.query('select public.pull_local_snapshot()')).rejects.toThrow('allowed account')
    await expect(pull()).rejects.toThrow('allowed account')
    await pg.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ email: 'miroslav.vicher@gmail.com', app_metadata: { provider: 'google' } })])
  })

  it('round-trips comment options and workout exercise comments through sync', async () => {
    const before = await pull()
    const settings = before.data.settings[0]
    const changes = emptyServerSnapshot()
    changes.settings = [{ ...settings, workout_comment_options: ['Strength limit', 'Fatigue'], updated_at: '2099-01-01T00:00:00Z' }]
    const group = { ...metadata(), name: 'Comment test group' }
    const exercise = { ...metadata(), name: 'Comment test exercise', body_part_group_id: group.id, machine: false, notes: null, strava_exercise_type: null }
    const workout = { ...metadata(), start_time: '2026-10-01T09:00:00Z', end_time: null, gym_id: null, note: null }
    const entry = { ...metadata(), workout_id: workout.id, exercise_id: exercise.id, exercise_order: 0, comment: 'Fatigue' }
    changes.body_part_groups = [group]
    changes.exercises = [exercise]
    changes.workouts = [workout]
    changes.workout_exercises = [entry]
    const response = await push(changes)
    expect(response.settings[0].workout_comment_options).toEqual(['Strength limit', 'Fatigue'])
    expect(response.workout_exercises[0].comment).toBe('Fatigue')
    const delta = await pull(before.cursor)
    expect(delta.data.settings[0].workout_comment_options).toEqual(['Strength limit', 'Fatigue'])
    expect(delta.data.workout_exercises.find((row) => row.id === entry.id)?.comment).toBe('Fatigue')
  })

  it('returns more than 1,000 rows and tombstones in a complete Pull', async () => {
    const changes = emptyServerSnapshot()
    changes.body_part_groups = Array.from({ length: 1001 }, (_, index) => ({ ...metadata(), name: `Bulk ${index}`, is_deleted: index === 0 }))
    await push(changes)
    const result = await pg.query<{ snapshot: ServerSnapshot }>('select public.pull_local_snapshot() as snapshot')
    expect(result.rows[0].snapshot.body_part_groups.length).toBeGreaterThan(1000)
    expect(result.rows[0].snapshot.body_part_groups.some((row) => row.name === 'Bulk 0' && row.is_deleted)).toBe(true)
    expect(Object.keys(result.rows[0].snapshot)).toHaveLength(7)
  })
})
