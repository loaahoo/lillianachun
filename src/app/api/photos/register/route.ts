import { NextRequest, NextResponse } from "next/server";
import { head } from "@vercel/blob";
import { db, photos } from "@/db";
import { getBoolSetting } from "@/lib/settings";
import { getFolderBySlug, PARTY_FOLDER_SLUG } from "@/lib/folders";

export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 25 * 1024 * 1024; // 25 MB
const MAX_VIDEO_SIZE = 200 * 1024 * 1024; // 200 MB
const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
];

/**
 * Registers a guest photo/video row after the browser uploaded the file
 * directly to Vercel Blob (see /api/photos/blob-upload). Verifies the blob
 * actually exists in our store with an allowed type and size before
 * inserting, then applies the same approval setting and Party Photos
 * folder as the form upload route.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const url = String(body.url ?? "");
    const pathname = String(body.pathname ?? "");
    const mimeType = String(body.mimeType ?? "");
    const uploaderName =
      String(body.uploaderName ?? "").trim().slice(0, 200) || "Guest";
    const rawCaption = String(body.caption ?? "").trim().slice(0, 500);
    const caption =
      body.source === "party"
        ? rawCaption
          ? `Party: ${rawCaption}`
          : "Party"
        : rawCaption || null;

    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
    }
    if (!parsed.hostname.endsWith(".blob.vercel-storage.com")) {
      return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
    }
    if (!pathname.startsWith("nanna-photos/")) {
      return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
    }
    if (!ALLOWED_TYPES.includes(mimeType)) {
      return NextResponse.json(
        { error: "Please upload a photo (JPG, PNG, WebP, GIF, or HEIC) or a video (MP4, MOV, or WebM)." },
        { status: 400 }
      );
    }

    // Confirm the blob is really in our store and within size limits.
    let meta;
    try {
      meta = await head(url);
    } catch {
      return NextResponse.json({ error: "Upload not found. Please try again." }, { status: 400 });
    }
    if (meta.pathname !== pathname) {
      return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
    }
    const maxSize = mimeType.startsWith("video/") ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;
    if (meta.size > maxSize) {
      return NextResponse.json(
        {
          error: mimeType.startsWith("video/")
            ? "Video is too large (max 200 MB)."
            : "Image is too large (max 25 MB).",
        },
        { status: 400 }
      );
    }

    const requireApproval = await getBoolSetting("requirePhotoApproval", true);
    const isParty = body.source === "party";
    const partyFolder = isParty
      ? await getFolderBySlug(PARTY_FOLDER_SLUG).catch(() => null)
      : null;

    const inserted = await db
      .insert(photos)
      .values({
        uploaderName,
        caption,
        folderId: partyFolder?.id ?? null,
        url,
        blobPathname: pathname,
        mimeType,
        status: requireApproval ? "pending" : "approved",
      })
      .returning({ id: photos.id });

    return NextResponse.json({
      ok: true,
      id: inserted[0]?.id,
      autoApproved: !requireApproval,
    });
  } catch (err) {
    console.error("Guest photo register error:", err);
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 500 });
  }
}
