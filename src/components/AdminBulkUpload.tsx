"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";

interface Folder {
  id: number;
  name: string;
  slug: string;
}

const ACCEPTED = /\.(jpe?g|png|webp|gif|heic|heif|mp4|mov|webm)$/i;
const MAX_IMAGE = 25 * 1024 * 1024; // 25 MB (DSLR JPEGs)
const MAX_VIDEO = 200 * 1024 * 1024; // 200 MB
const MAX_BATCH = 500;

type ItemStatus = "queued" | "uploading" | "done" | "error";
interface QueueItem {
  id: number;
  file: File;
  status: ItemStatus;
  progress: number;
  error?: string;
}

function mimeFor(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  const map: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    heic: "image/heic",
    heif: "image/heif",
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
  };
  return map[ext ?? ""] ?? "";
}

function sizeError(file: File): string | undefined {
  const isVideo = mimeFor(file).startsWith("video/");
  if (isVideo && file.size > MAX_VIDEO) return "Video over 200 MB";
  if (!isVideo && file.size > MAX_IMAGE) return "Photo over 25 MB";
  return undefined;
}

async function walkEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const file = await new Promise<File | null>((resolve) =>
      (entry as FileSystemFileEntry).file(resolve, () => resolve(null))
    );
    return file && ACCEPTED.test(file.name) ? [file] : [];
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const out: File[] = [];
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve) =>
        reader.readEntries(resolve, () => resolve([]))
      );
      if (batch.length === 0) break;
      for (const child of batch) out.push(...(await walkEntry(child)));
    }
    return out;
  }
  return [];
}

let nextId = 0;

export default function AdminBulkUpload({
  readOnly,
  onUploaded,
}: {
  readOnly: boolean;
  onUploaded?: () => void;
}) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [folderId, setFolderId] = useState<number | null>(null);
  const [newFolder, setNewFolder] = useState("");
  const [creating, setCreating] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [uploaderName, setUploaderName] = useState("Angela");
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const loadFolders = useCallback(async () => {
    const res = await fetch("/api/admin/folders", { credentials: "include" });
    const data = await res.json().catch(() => ({ folders: [] }));
    const list: Folder[] = data.folders ?? [];
    setFolders(list);
    setFolderId((prev) =>
      prev && list.some((f) => f.id === prev)
        ? prev
        : (list.find((f) => f.slug === "pictures-with-nanna")?.id ?? list[0]?.id ?? null)
    );
  }, []);

  useEffect(() => {
    loadFolders().catch(() => {});
  }, [loadFolders]);

  async function createFolder() {
    const name = newFolder.trim();
    if (!name || creating) return;
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/admin/folders", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not create folder.");
      setNewFolder("");
      await loadFolders();
      if (data.folder?.id) setFolderId(data.folder.id);
      setMessage(`Folder "${data.folder?.name ?? name}" is ready.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create folder.");
    } finally {
      setCreating(false);
    }
  }

  const addFiles = useCallback((files: File[]) => {
    setMessage("");
    setError("");
    setQueue((prev) => {
      const room = Math.max(0, MAX_BATCH - prev.length);
      const additions = files
        .filter((f) => ACCEPTED.test(f.name))
        .slice(0, room)
        .map((file) => {
          const err = sizeError(file);
          return {
            id: nextId++,
            file,
            status: (err ? "error" : "queued") as ItemStatus,
            progress: 0,
            error: err,
          };
        });
      return [...prev, ...additions];
    });
  }, []);

  async function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (busy || readOnly) return;
    const entries = Array.from(e.dataTransfer.items ?? [])
      .map((item) =>
        typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null
      )
      .filter((en): en is FileSystemEntry => en != null);
    if (entries.length > 0) {
      const nested = await Promise.all(entries.map(walkEntry));
      addFiles(nested.flat());
    } else {
      addFiles(Array.from(e.dataTransfer.files ?? []));
    }
  }

  async function uploadOne(item: QueueItem): Promise<boolean> {
    const safeName = item.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const pathname = `nanna-photos/${Date.now()}-${safeName}`;
    const mimeType = mimeFor(item.file);
    const attempt = (access: "public" | "private") =>
      upload(pathname, item.file, {
        access,
        handleUploadUrl: "/api/admin/photos/blob-upload",
        contentType: mimeType,
        multipart: item.file.size > 10 * 1024 * 1024,
        onUploadProgress: ({ percentage }) =>
          setQueue((prev) =>
            prev.map((i) => (i.id === item.id ? { ...i, progress: percentage } : i))
          ),
      });
    try {
      let blob;
      try {
        blob = await attempt("public");
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : "";
        if (msg.includes("private") || msg.includes("access")) {
          blob = await attempt("private");
        } else {
          throw err;
        }
      }
      const res = await fetch("/api/admin/photos/register", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: blob.url,
          pathname: blob.pathname,
          mimeType,
          folderId,
          uploaderName: uploaderName.trim(),
          caption: caption.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not register upload.");
      setQueue((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: "done", progress: 100 } : i))
      );
      return true;
    } catch (err) {
      setQueue((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? {
                ...i,
                status: "error",
                error: err instanceof Error ? err.message : "Upload failed",
              }
            : i
        )
      );
      return false;
    }
  }

  async function startUpload() {
    if (!folderId) {
      setError("Pick a folder first.");
      return;
    }
    const pending = queue.filter(
      (i) => i.status === "queued" || (i.status === "error" && !sizeError(i.file))
    );
    if (pending.length === 0) {
      setError("Add some photos or videos first.");
      return;
    }
    setError("");
    setMessage("");
    setBusy(true);
    setQueue((prev) =>
      prev.map((i) =>
        pending.some((p) => p.id === i.id)
          ? { ...i, status: "uploading", progress: 0, error: undefined }
          : i
      )
    );
    let done = 0;
    let failed = 0;
    const workers = Array.from({ length: Math.min(3, pending.length) }, async (_, w) => {
      for (let idx = w; idx < pending.length; idx += Math.min(3, pending.length)) {
        if (await uploadOne(pending[idx])) done++;
        else failed++;
      }
    });
    await Promise.all(workers);
    setBusy(false);
    const folderName = folders.find((f) => f.id === folderId)?.name ?? "the folder";
    setMessage(
      `${done} uploaded to ${folderName} and approved.` +
        (failed ? ` ${failed} failed, press Upload again to retry those.` : "")
    );
    if (done > 0) onUploaded?.();
  }

  const queued = queue.filter((i) => i.status === "queued").length;
  const doneCount = queue.filter((i) => i.status === "done").length;

  return (
    <div className="mt-6 rounded-2xl bg-white p-5 shadow-sm sm:p-6">
      <h2 className="font-display text-2xl text-ocean-deep">📁 Folders &amp; Bulk Upload</h2>
      <p className="mt-1 text-sm text-ink/60">
        Upload a whole batch at once (for example Angela&apos;s DSLR photos) straight into a
        gallery folder. Files go directly to storage, so big photos work: up to 25 MB per
        photo and 200 MB per video. Admin uploads are approved right away.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="bulk-folder" className="mb-1 block text-sm font-bold text-ink">
            Upload into folder
          </label>
          <select
            id="bulk-folder"
            value={folderId ?? ""}
            onChange={(e) => setFolderId(Number(e.target.value))}
            disabled={readOnly || busy}
            className="w-full rounded-xl border border-[color:var(--sand-deep)] bg-white px-4 py-2.5 outline-none ring-ocean/40 focus:ring-2"
          >
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="new-folder" className="mb-1 block text-sm font-bold text-ink">
            Or create a new folder
          </label>
          <div className="flex gap-2">
            <input
              id="new-folder"
              type="text"
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
              placeholder="e.g. Photo Booth"
              disabled={readOnly || creating}
              className="min-w-0 flex-1 rounded-xl border border-[color:var(--sand-deep)] bg-white px-4 py-2.5 outline-none ring-ocean/40 focus:ring-2"
            />
            <button
              type="button"
              onClick={createFolder}
              disabled={readOnly || creating || !newFolder.trim()}
              className="shrink-0 rounded-full bg-ocean px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-ocean/90 disabled:opacity-50"
            >
              {creating ? "Creating…" : "Create folder"}
            </button>
          </div>
        </div>
        <div>
          <label htmlFor="bulk-name" className="mb-1 block text-sm font-bold text-ink">
            Shared by <span className="text-ink/50">(optional)</span>
          </label>
          <input
            id="bulk-name"
            type="text"
            value={uploaderName}
            onChange={(e) => setUploaderName(e.target.value)}
            disabled={readOnly || busy}
            className="w-full rounded-xl border border-[color:var(--sand-deep)] bg-white px-4 py-2.5 outline-none ring-ocean/40 focus:ring-2"
          />
        </div>
        <div>
          <label htmlFor="bulk-caption" className="mb-1 block text-sm font-bold text-ink">
            Caption for this batch <span className="text-ink/50">(optional)</span>
          </label>
          <input
            id="bulk-caption"
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="e.g. Pictures with Nanna at the photo booth"
            disabled={readOnly || busy}
            className="w-full rounded-xl border border-[color:var(--sand-deep)] bg-white px-4 py-2.5 outline-none ring-ocean/40 focus:ring-2"
          />
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={`mt-5 rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
          dragOver ? "border-ocean bg-ocean/5" : "border-[color:var(--sand-deep)] bg-sand/50"
        }`}
      >
        <p className="font-bold text-ink">Drag &amp; drop photos, videos, or whole folders here</p>
        <p className="mt-1 text-sm text-ink/60">JPG, PNG, WebP, GIF, HEIC, MP4, MOV, WebM</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={readOnly || busy}
            className="rounded-full bg-hibiscus px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-hibiscus/90 disabled:opacity-50"
          >
            Choose files
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            disabled={readOnly || busy}
            className="rounded-full bg-ink/10 px-6 py-2.5 text-sm font-bold text-ink transition-colors hover:bg-ink/20 disabled:opacity-50"
          >
            Choose a folder
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,video/*,.heic,.heif"
          className="hidden"
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          // @ts-expect-error non-standard directory picker attributes
          webkitdirectory=""
          directory=""
          className="hidden"
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {queue.length > 0 && (
        <div className="mt-4 max-h-64 overflow-y-auto rounded-xl bg-sand/60 p-3">
          <p className="mb-2 text-sm font-bold text-ink">
            {queue.length} file{queue.length === 1 ? "" : "s"} · {doneCount} done
          </p>
          <ul className="space-y-1 text-sm">
            {queue.map((i) => (
              <li key={i.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{i.file.name}</span>
                <span className="shrink-0 text-xs text-ink/50">
                  {(i.file.size / 1024 / 1024).toFixed(1)} MB
                </span>
                <span
                  className={`shrink-0 text-xs font-bold ${
                    i.status === "done"
                      ? "text-palm"
                      : i.status === "error"
                        ? "text-hibiscus"
                        : "text-ink/60"
                  }`}
                >
                  {i.status === "done"
                    ? "✓ Done"
                    : i.status === "error"
                      ? i.error ?? "Failed"
                      : i.status === "uploading"
                        ? `${Math.round(i.progress)}%`
                        : "Waiting"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={startUpload}
          disabled={readOnly || busy || queued === 0}
          className="rounded-full bg-palm px-7 py-3 font-bold text-white transition-colors hover:bg-palm/90 disabled:opacity-50"
        >
          {busy ? "Uploading…" : `Upload ${queued} file${queued === 1 ? "" : "s"}`}
        </button>
        {queue.length > 0 && !busy && (
          <button
            type="button"
            onClick={() => setQueue([])}
            className="rounded-full bg-ink/10 px-5 py-2.5 text-sm font-bold text-ink transition-colors hover:bg-ink/20"
          >
            Clear list
          </button>
        )}
      </div>
      {message && <p className="mt-3 text-sm font-semibold text-palm">{message}</p>}
      {error && <p className="mt-3 text-sm font-semibold text-hibiscus">{error}</p>}
      {readOnly && (
        <p className="mt-3 text-sm text-ink/60">View-only accounts can&apos;t upload.</p>
      )}
    </div>
  );
}
