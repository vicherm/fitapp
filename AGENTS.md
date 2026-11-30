# Agent Instructions

## Maintain the master database schema script

The GymLog database schema is managed through incremental migrations stored in `supabase/migrations/`. A master schema script (`0000000000_master_schema.sql`) enables creation of the complete database from scratch without manually applying each incremental migration.

**When to regenerate the master script:**

After creating or modifying any file in `supabase/migrations/` that contains SQL schema changes, regenerate the master schema script:

```powershell
# Run from the repository root
$migrations = @(
    '202609230001_initial_schema.sql',
    '202609230002_restrict_to_google_user.sql',
    '202609240003_strava_tables.sql',
    '202609240004_workout_strava_links.sql',
    '202610060005_strava_upload_reservations.sql',
    '202610260006_workout_notes.sql',
    '202610310007_client_generated_uuid_ids.sql',
    '202610310008_add_is_deleted.sql',
    '202610310009_manual_local_sync.sql',
    '202610310010_incremental_pull.sql',
    '202610310011_sync_cooldown.sql',
    '202611290012_set_classification.sql',
    '202611290013_exercise_types.sql',
    '202611300014_workout_comments.sql'
    # Add new migrations here in chronological order
)

$migrationsDir = "supabase/migrations"
$outputFile = "$migrationsDir/0000000000_master_schema.sql"

$header = @"
-- GymLog Master Database Schema
-- Generated: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
-- This master script creates the complete GymLog database schema from scratch.
-- It combines all incremental migrations in chronological order.
--
-- Individual migration files should still exist for historical reference and
-- incremental development. This master script enables fresh database creation.
--
-- Applied migrations in order:
"@

$content = $header + "`n"
$content += ($migrations | ForEach-Object { "-- $_" }) -join "`n"
$content += "`n`n"

foreach ($migration in $migrations) {
    $filePath = Join-Path $migrationsDir $migration
    if (Test-Path $filePath) {
        $content += "`n-- ============================================================`n"
        $content += "-- Migration: $migration`n"
        $content += "-- ============================================================`n`n"
        $content += (Get-Content $filePath -Raw) + "`n"
    }
}

Set-Content -Path $outputFile -Value $content -Encoding UTF8
Write-Host "Master schema script regenerated: $outputFile"
```

**Checklist for schema changes:**

1. Create the incremental migration file in `supabase/migrations/` following the naming convention: `YYYYMMDDHHmm_description.sql`
2. Test the migration against a development Supabase project
3. Add the new migration filename to the `$migrations` array in this script (above)
4. Run the PowerShell script to regenerate `0000000000_master_schema.sql`
5. Commit both the incremental migration and the regenerated master script together
6. Update `DATABASE.md` to document the schema changes

**Using the master script:**

The master script is used to create a fresh GymLog database without history:

```bash
# Apply with Supabase CLI (requires SUPABASE_ACCESS_TOKEN)
supabase db push --file supabase/migrations/0000000000_master_schema.sql
```

---

## Keep `PRODUCT.md` current

`PRODUCT.md` is the source of truth for GymLog behavior. Every agent that adds, removes, or changes user-visible functionality must update `PRODUCT.md` in the same change. Do not treat a feature as complete until the implementation and product specification agree.

Before changing code:

1. Read the relevant section of `PRODUCT.md`.
2. Decide whether the requested change introduces a new requirement, changes an existing requirement, or removes one.
3. If the requirement is not represented, add it to the appropriate section instead of documenting it only in code comments or the README.

After changing code:

1. Re-read the affected product section and update it to describe the behavior that actually exists.
2. Remove or rewrite requirements that are no longer true.
3. Update `Last Updated` to the current date (`YYYY-MM-DD`).
4. Increment `Version` for externally visible product behavior changes; keep the existing version for wording-only corrections.
5. Check that routes, data entities, backup/export formats, and platform constraints mentioned in the spec still match the implementation.
6. Mention any intentionally unimplemented or deferred requirement in the final response.

## Documentation rules

- Keep requirements user-observable and implementation-independent where possible.
- Document important edge cases, validation rules, persistence behavior, and mobile/desktop interaction behavior.
- Do not claim a feature is implemented unless it is present in the current source and verified where practical.
- Keep the existing structure and terminology of `PRODUCT.md`; avoid creating duplicate requirements in other files.
- If a change affects multiple screens or data flows, update every affected section, not just the section where the work started.

## Verification

For a product change, compare the final code and `PRODUCT.md` before handing off. Run the project’s relevant checks, normally `npm run build` and `npm run lint`, and report failures or warnings. If a requirement cannot be verified automatically, state what remains to be checked manually.
