import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db, photos } from "@/db";
import { getFolderBySlug, PARTY_FOLDER_SLUG } from "@/lib/folders";

export const dynamic = "force-dynamic";

/**
 * Approved party-day photos and videos only. These live on the party-upload
 * page for browsing and downloading, kept separate from the gallery
 * slideshow (which excludes this folder).
 */
export async function GET() {
  try {
    const folder = await getFolderBySlug(PARTY_FOLDER_SLUG);
    if (!folder) return NextResponse.json({ photos: [] });
    const rows = await db
      .select({
        id: photos.id,
        uploaderName: photos.uploaderName,
        caption: photos.caption,
        mimeType: photos.mimeType,
        createdAt: photos.createdAt,
      })
      .from(photos)
      .where(and(eq(photos.status, "approved"), eq(photos.folderId, folder.id)))
      .orderBy(desc(photos.createdAt));
    const withUrls = rows.map((r) => ({
      ...r,
      url: `/api/photos/image/${r.id}`,
      downloadUrl: `/api/photos/image/${r.id}?download=1`,
    }));
    return NextResponse.json({ photos: withUrls });
  } catch (err) {
    console.error("Party photos error:", err);
    return NextResponse.json({ photos: [] });
  }
}
