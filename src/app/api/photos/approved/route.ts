import { NextResponse } from "next/server";
import { and, desc, eq, isNull, ne, or } from "drizzle-orm";
import { db, photos } from "@/db";
import { ensurePhotoFolders, getFolderBySlug, PARTY_FOLDER_SLUG } from "@/lib/folders";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensurePhotoFolders();
    // Party-day uploads stay out of the gallery slideshow; they live on the
    // party-upload page for browsing and downloading instead.
    const partyFolder = await getFolderBySlug(PARTY_FOLDER_SLUG).catch(() => null);
    const rows = await db
      .select({
        id: photos.id,
        uploaderName: photos.uploaderName,
        caption: photos.caption,
        mimeType: photos.mimeType,
        folderId: photos.folderId,
        createdAt: photos.createdAt,
      })
      .from(photos)
      .where(
        partyFolder
          ? and(
              eq(photos.status, "approved"),
              or(isNull(photos.folderId), ne(photos.folderId, partyFolder.id))
            )
          : eq(photos.status, "approved")
      )
      .orderBy(desc(photos.reviewedAt));
    // Serve every image through the signed-URL proxy for private-store support.
    const withUrls = rows.map((r) => ({ ...r, url: `/api/photos/image/${r.id}` }));
    return NextResponse.json({ photos: withUrls });
  } catch (err) {
    console.error("Approved photos error:", err);
    return NextResponse.json({ photos: [] });
  }
}
