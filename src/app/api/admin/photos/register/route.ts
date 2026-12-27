import { NextRequest, NextResponse } from "next/server";
import { db, photos } from "@/db";
import { requireRole } from "@/lib/auth";
import { getFolderById } from "@/lib/folders";

export const dynamic = "force-dynamic";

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
 * Registers a photo row after the admin bulk uploader has sent the file
 * directly to Vercel Blob. Admin uploads are auto-approved.
 */
export async function POST(req: NextRequest) {
  const { session, denied } = await requireRole("editor");
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const url = String(body.url ?? "");
  const pathname = String(body.pathname ?? "");
  const mimeType = String(body.mimeType ?? "");
  const folderId = Number(body.folderId);
  const uploaderName =
    String(body.uploaderName ?? "").trim().slice(0, 200) ||
    session.name ||
    "Family";
  const caption = String(body.caption ?? "").trim() || null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json({ error: "Invalid blob URL." }, { status: 400 });
  }
  if (!parsed.hostname.endsWith(".blob.vercel-storage.com")) {
    return NextResponse.json({ error: "Invalid blob URL." }, { status: 400 });
  }
  if (!pathname.startsWith("nanna-photos/")) {
    return NextResponse.json({ error: "Invalid blob pathname." }, { status: 400 });
  }
  if (!ALLOWED_TYPES.includes(mimeType)) {
    return NextResponse.json({ error: "Unsupported file type." }, { status: 400 });
  }
  const folder = Number.isFinite(folderId) ? await getFolderById(folderId) : null;
  if (!folder) {
    return NextResponse.json({ error: "Pick a folder first." }, { status: 400 });
  }

  const [inserted] = await db
    .insert(photos)
    .values({
      uploaderName,
      caption,
      url,
      blobPathname: pathname,
      mimeType,
      status: "approved",
      folderId: folder.id,
      reviewedAt: new Date(),
    })
    .returning({ id: photos.id });
  return NextResponse.json({ ok: true, id: inserted?.id, folder: folder.name });
}
