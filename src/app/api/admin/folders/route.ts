import { NextRequest, NextResponse } from "next/server";
import { db, photoFolders } from "@/db";
import { requireRole } from "@/lib/auth";
import { ensurePhotoFolders, listFolders, slugifyFolderName } from "@/lib/folders";

export const dynamic = "force-dynamic";

export async function GET() {
  const { denied } = await requireRole("viewer");
  if (denied) return denied;
  const folders = await listFolders();
  return NextResponse.json({ folders });
}

export async function POST(req: NextRequest) {
  const { denied } = await requireRole("editor");
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim().slice(0, 200);
  if (!name) {
    return NextResponse.json({ error: "Folder name is required." }, { status: 400 });
  }
  const slug = slugifyFolderName(name);
  if (!slug) {
    return NextResponse.json({ error: "Folder name needs letters or numbers." }, { status: 400 });
  }
  await ensurePhotoFolders();
  const existing = await listFolders();
  const dupe = existing.find((f) => f.slug === slug);
  if (dupe) return NextResponse.json({ folder: dupe });
  const sortOrder = existing.reduce((m, f) => Math.max(m, f.sortOrder), 0) + 1;
  const [folder] = await db
    .insert(photoFolders)
    .values({ name, slug, sortOrder })
    .returning();
  return NextResponse.json({ folder });
}
