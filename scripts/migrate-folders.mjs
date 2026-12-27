/**
 * Creates photo_folders, adds photos.folder_id, seeds Party Photos and
 * Pictures with Nanna. Idempotent and additive; existing photos keep
 * folder_id NULL (visible under All Photos only).
 * The API routes also run this lazily via src/lib/folders.ts, so running
 * this script manually is optional.
 * Run: node --env-file=.env.local scripts/migrate-folders.mjs
 */
const { neon } = await import("@neondatabase/serverless");
const sql = neon(process.env.DATABASE_URL);

await sql`
  CREATE TABLE IF NOT EXISTS photo_folders (
    id SERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(200) NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )
`;
await sql`ALTER TABLE photos ADD COLUMN IF NOT EXISTS folder_id INTEGER`;
await sql`
  INSERT INTO photo_folders (name, slug, sort_order) VALUES
    ('Party Photos', 'party-photos', 1),
    ('Pictures with Nanna', 'pictures-with-nanna', 2)
  ON CONFLICT (slug) DO NOTHING
`;
const folders = await sql`SELECT id, name, slug FROM photo_folders ORDER BY sort_order, id`;
console.log("folders:", folders.map((f) => `${f.id}:${f.name}`).join(", "));
