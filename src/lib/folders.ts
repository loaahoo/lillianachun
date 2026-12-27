import { asc, eq, sql } from "drizzle-orm";
import { db, photoFolders } from "@/db";

export const PARTY_FOLDER_SLUG = "party-photos";
export const NANNA_FOLDER_SLUG = "pictures-with-nanna";

let ensured: Promise<void> | null = null;

/**
 * Idempotent, additive migration run lazily by the API routes (there is no
 * direct production DB access from the dev environment). Creates the folders
 * table, adds photos.folder_id, and seeds the two party folders. Existing
 * photos keep folder_id NULL, so they show under "All Photos" only.
 */
export function ensurePhotoFolders(): Promise<void> {
  if (!ensured) {
    ensured = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS photo_folders (
          id SERIAL PRIMARY KEY,
          name VARCHAR(200) NOT NULL,
          slug VARCHAR(200) NOT NULL UNIQUE,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )
      `);
      await db.execute(sql`
        ALTER TABLE photos ADD COLUMN IF NOT EXISTS folder_id INTEGER
      `);
      await db.execute(sql`
        INSERT INTO photo_folders (name, slug, sort_order) VALUES
          ('Party Photos', ${PARTY_FOLDER_SLUG}, 1),
          ('Pictures with Nanna', ${NANNA_FOLDER_SLUG}, 2)
        ON CONFLICT (slug) DO NOTHING
      `);
    })().catch((err) => {
      ensured = null;
      throw err;
    });
  }
  return ensured;
}

export function slugifyFolderName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 190);
}

export async function listFolders() {
  await ensurePhotoFolders();
  return db
    .select()
    .from(photoFolders)
    .orderBy(asc(photoFolders.sortOrder), asc(photoFolders.id));
}

export async function getFolderBySlug(slug: string) {
  await ensurePhotoFolders();
  const [folder] = await db
    .select()
    .from(photoFolders)
    .where(eq(photoFolders.slug, slug))
    .limit(1);
  return folder ?? null;
}

export async function getFolderById(id: number) {
  await ensurePhotoFolders();
  const [folder] = await db
    .select()
    .from(photoFolders)
    .where(eq(photoFolders.id, id))
    .limit(1);
  return folder ?? null;
}
