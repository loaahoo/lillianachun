import { NextResponse } from "next/server";
import { and, count, eq, isNotNull } from "drizzle-orm";
import { db, photos } from "@/db";
import { listFolders, PARTY_FOLDER_SLUG } from "@/lib/folders";

export const dynamic = "force-dynamic";

/** Public folder list with approved-photo counts, for gallery navigation. */
export async function GET() {
  try {
    const folders = await listFolders();
    const counts = await db
      .select({ folderId: photos.folderId, total: count() })
      .from(photos)
      .where(and(eq(photos.status, "approved"), isNotNull(photos.folderId)))
      .groupBy(photos.folderId);
    const byId = new Map(counts.map((c) => [c.folderId, c.total]));
    return NextResponse.json({
      folders: folders.filter((f) => f.slug !== PARTY_FOLDER_SLUG).map((f) => ({
        id: f.id,
        name: f.name,
        slug: f.slug,
        count: byId.get(f.id) ?? 0,
      })),
    });
  } catch (err) {
    console.error("Folders error:", err);
    return NextResponse.json({ folders: [] });
  }
}
