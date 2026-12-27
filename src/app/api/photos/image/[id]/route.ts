import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, photos } from "@/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Serves a photo's bytes by proxying the Vercel Blob store with the
 * server-side token. Works with both private and public Blob stores.
 * Approved photos are public; pending/rejected photos require an admin session.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const photoId = Number(id);
  if (!Number.isFinite(photoId)) {
    return NextResponse.json({ error: "Invalid photo id." }, { status: 400 });
  }

  const [photo] = await db.select().from(photos).where(eq(photos.id, photoId)).limit(1);
  if (!photo) {
    return NextResponse.json({ error: "Photo not found." }, { status: 404 });
  }

  if (photo.status !== "approved") {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Not available." }, { status: 403 });
    }
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  try {
    const upstream = await fetch(photo.url, {
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
    });
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json({ error: "Image unavailable." }, { status: 502 });
    }
    const download = req.nextUrl.searchParams.get("download") === "1";
    const baseName =
      (photo.blobPathname ?? `nanna-photo-${photo.id}`)
        .split("/")
        .pop()
        ?.replace(/[^a-zA-Z0-9._-]/g, "_") || `nanna-photo-${photo.id}`;
    const disposition = (name: string): Record<string, string> =>
      download ? { "Content-Disposition": `attachment; filename="${name}"` } : {};
    // HEIC/HEIF (iPhone photos) do not render in most browsers, so convert
    // to JPEG on the fly. The CDN cache header below means each photo is
    // only converted once per cache window.
    const mime = photo.mimeType ?? upstream.headers.get("content-type") ?? "";
    if (mime === "image/heic" || mime === "image/heif") {
      const input = Buffer.from(await upstream.arrayBuffer());
      const convert = (await import("heic-convert")).default;
      const jpeg = await convert({ buffer: input, format: "JPEG", quality: 0.85 });
      return new NextResponse(Buffer.from(jpeg), {
        status: 200,
        headers: {
          "Content-Type": "image/jpeg",
          ...disposition(baseName.replace(/\.(heic|heif)$/i, ".jpg")),
          "Cache-Control": "public, max-age=3600, s-maxage=86400",
        },
      });
    }
    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") ?? photo.mimeType ?? "image/jpeg",
        ...disposition(baseName),
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Image unavailable." }, { status: 502 });
  }
}
