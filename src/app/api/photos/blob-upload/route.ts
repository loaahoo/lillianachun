import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";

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
 * Issues short-lived client tokens so guests on the party-upload page can
 * send photos and videos straight from their phone to Vercel Blob, bypassing
 * the ~4.5 MB serverless request-body limit that blocked real phone videos.
 * The browser registers the photo row afterwards via /api/photos/register,
 * which verifies the blob before inserting.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as HandleUploadBody | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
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
        // No-op: the guest UI registers the photo row after upload finishes.
      },
    });
    return NextResponse.json(json);
  } catch (err) {
    console.error("Guest blob upload token error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload token failed." },
      { status: 400 }
    );
  }
}
