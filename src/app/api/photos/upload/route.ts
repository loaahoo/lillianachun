import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { db, photos } from "@/db";
import { getBoolSetting } from "@/lib/settings";
import { getFolderBySlug, PARTY_FOLDER_SLUG } from "@/lib/folders";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "video/mp4", "video/quicktime", "video/webm"];

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    // Name is optional; the column is NOT NULL, so default blank to "Guest".
    const uploaderName = String(form.get("uploaderName") ?? "").trim() || "Guest";
    const rawCaption = String(form.get("caption") ?? "").trim();
    // Party-page uploads are tagged so the family can spot them in admin.
    const caption =
      form.get("source") === "party"
        ? rawCaption
          ? `Party: ${rawCaption}`
          : "Party"
        : rawCaption || null;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No photo or video file provided." }, { status: 400 });
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json({ error: "Please upload a photo (JPG, PNG, WebP, GIF, or HEIC) or a video (MP4, MOV, or WebM)." }, { status: 400 });
    }
    const maxSize = file.type.startsWith("video/") ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: file.type.startsWith("video/") ? "Video is too large (max 50 MB)." : "Image is too large (max 10 MB)." },
        { status: 400 }
      );
    }

    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      console.error("BLOB_READ_WRITE_TOKEN is not configured.");
      return NextResponse.json(
        { error: "Photo storage is not configured yet. Please try again later." },
        { status: 503 }
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    // Try public access first; fall back to private if the store is private.
    let blob: { url: string; pathname: string };
    try {
      blob = await put(`nanna-photos/${Date.now()}-${safeName}`, file, {
        access: "public",
        addRandomSuffix: true,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.toLowerCase().includes("private")) {
        blob = (await put(`nanna-photos/${Date.now()}-${safeName}`, file, {
          access: "private" as never,
          addRandomSuffix: true,
        })) as { url: string; pathname: string };
      } else {
        throw err;
      }
    }

    const requireApproval = await getBoolSetting("requirePhotoApproval", true);
    // Party-page uploads land in the Party Photos folder, kept separate
    // from the gallery slideshow. Homepage uploads go to the gallery.
    const isParty = form.get("source") === "party";
    const partyFolder = isParty
      ? await getFolderBySlug(PARTY_FOLDER_SLUG).catch(() => null)
      : null;

    const inserted = await db.insert(photos).values({
      uploaderName,
      caption,
      folderId: partyFolder?.id ?? null,
      // For private stores the raw URL is not publicly readable; images are
      // always served through /api/photos/image/[id], which signs a URL.
      url: blob.url,
      blobPathname: blob.pathname,
      mimeType: file.type,
      status: requireApproval ? "pending" : "approved",
    }).returning({ id: photos.id });

    return NextResponse.json({ ok: true, id: inserted[0]?.id, autoApproved: !requireApproval });
  } catch (err) {
    console.error("Photo upload error:", err);
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 500 });
  }
}
