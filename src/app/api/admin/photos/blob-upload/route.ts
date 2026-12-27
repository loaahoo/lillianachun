import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { requireRole } from "@/lib/auth";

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
 * Issues short-lived client tokens so the admin bulk uploader can send large
 * DSLR files straight from the browser to Vercel Blob, bypassing the ~4.5 MB
 * serverless request-body limit. Editor/owner only.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as HandleUploadBody | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  // The upload-completed callback comes from Vercel Blob without our cookie;
  // we register photos from the browser instead, so only token requests
  // (which carry the admin cookie) need the role check.
  if (body.type === "blob.generate-client-token") {
    const { denied } = await requireRole("editor");
    if (denied) return denied;
  }
  try {
    const json = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith("nanna-photos/")) {
          throw new Error("Invalid upload path.");
        }
        return {
          allowedContentTypes: ALLOWED_TYPES,
          maximumSizeInBytes: 200 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        // No-op: the admin UI registers the photo row after upload finishes.
      },
    });
    return NextResponse.json(json);
  } catch (err) {
    console.error("Admin blob upload token error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload token failed." },
      { status: 400 }
    );
  }
}
