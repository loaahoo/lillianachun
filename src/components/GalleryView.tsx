"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pikake } from "@/components/TropicalDecor";
import GalleryMusicPlayer from "@/components/GalleryMusicPlayer";
import { shuffle } from "@/lib/shuffle";

interface ApprovedPhoto {
  id: number;
  uploaderName: string;
  caption: string | null;
  mimeType: string | null;
  folderId: number | null;
  url: string;
}

interface GalleryFolder {
  id: number;
  name: string;
  slug: string;
  count: number;
}

const SLIDE_MS = 6000;

export default function GalleryView() {
  const [allPhotos, setAllPhotos] = useState<ApprovedPhoto[]>([]);
  const [folders, setFolders] = useState<GalleryFolder[]>([]);
  const [folderId, setFolderId] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [showUi, setShowUi] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/photos/approved").then((r) => r.json()).catch(() => ({ photos: [] })),
      fetch("/api/photos/folders").then((r) => r.json()).catch(() => ({ folders: [] })),
    ])
      .then(([d, f]) => {
        setAllPhotos(shuffle(d.photos ?? []));
        setFolders(f.folders ?? []);
      })
      .finally(() => setLoaded(true));
  }, []);

  const photos =
    folderId === null ? allPhotos : allPhotos.filter((p) => p.folderId === folderId);

  function pickFolder(id: number | null) {
    setFolderId(id);
    setIndex(0);
    setPlaying(true);
    pokeUi();
  }

  const folderTabs = (
    <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
      <button
        onClick={() => pickFolder(null)}
        className={`rounded-full px-4 py-1.5 text-sm font-bold backdrop-blur transition-colors ${
          folderId === null ? "bg-hibiscus text-white" : "bg-white/15 text-white hover:bg-white/25"
        }`}
      >
        All Photos ({allPhotos.length})
      </button>
      {folders.map((f) => (
        <button
          key={f.id}
          onClick={() => pickFolder(f.id)}
          className={`rounded-full px-4 py-1.5 text-sm font-bold backdrop-blur transition-colors ${
            folderId === f.id ? "bg-hibiscus text-white" : "bg-white/15 text-white hover:bg-white/25"
          }`}
        >
          📁 {f.name} ({f.count})
        </button>
      ))}
    </div>
  );

  const next = useCallback(
    () => setIndex((i) => (photos.length ? (i + 1) % photos.length : 0)),
    [photos.length]
  );
  const prev = useCallback(
    () => setIndex((i) => (photos.length ? (i - 1 + photos.length) % photos.length : 0)),
    [photos.length]
  );

  const isVideo = (p?: ApprovedPhoto) => !!p?.mimeType?.startsWith("video/");

  // Auto-advance (videos advance when they finish playing)
  useEffect(() => {
    if (!playing || photos.length < 2 || isVideo(photos[index])) return;
    const t = setInterval(next, SLIDE_MS);
    return () => clearInterval(t);
  }, [playing, photos, index, next]);

  // Keyboard controls
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === "f" || e.key === "F") toggleFullscreen();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev]);

  // Auto-hide UI chrome while playing
  function pokeUi() {
    setShowUi(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShowUi(false), 3500);
  }
  useEffect(() => {
    pokeUi();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-white">
        <p className="animate-pulse font-display text-2xl">Loading memories…</p>
      </div>
    );
  }

  if (allPhotos.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-black px-4 text-center text-white">
        <Pikake className="h-14 w-14 text-white/80" />
        <h1 className="font-display text-3xl">No photos yet</h1>
        <p className="max-w-md text-white/70">
          Once the family approves the first photos of Nanna, they&apos;ll play
          here as a full-screen slideshow.
        </p>
        <Link
          href="/#share-a-photo"
          className="mt-2 rounded-full bg-hibiscus px-8 py-3 font-bold text-white transition-colors hover:bg-hibiscus/90"
        >
          Share the first photo
        </Link>
        <Link href="/" className="text-sm text-white/60 underline hover:text-white">
          Back to home
        </Link>
      </div>
    );
  }

  if (photos.length === 0) {
    const folderName = folders.find((f) => f.id === folderId)?.name ?? "This folder";
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-black px-4 text-center text-white">
        {folderTabs}
        <Pikake className="h-14 w-14 text-white/80" />
        <h1 className="font-display text-3xl">{folderName}</h1>
        <p className="max-w-md text-white/70">
          No photos in this folder yet. Check back soon, or share yours.
        </p>
        <Link
          href="/party-upload"
          className="mt-2 rounded-full bg-hibiscus px-8 py-3 font-bold text-white transition-colors hover:bg-hibiscus/90"
        >
          Share party photos &amp; videos
        </Link>
        <Link href="/" className="text-sm text-white/60 underline hover:text-white">
          Back to home
        </Link>
      </div>
    );
  }

  const current = photos[Math.min(index, photos.length - 1)];

  return (
    <div
      className="relative flex min-h-screen select-none flex-col items-center justify-center overflow-hidden bg-black"
      onMouseMove={pokeUi}
      onTouchStart={pokeUi}
    >
      {/* Blurred backdrop (photos only) */}
      {!isVideo(current) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={current.url}
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-30 blur-2xl"
        />
      )}

      {/* Main slide */}
      <figure key={current.id} className="animate-fade-slow relative z-10 flex h-screen w-full flex-col items-center justify-center p-4 pb-24">
        {isVideo(current) ? (
          <video
            src={current.url}
            autoPlay
            muted
            playsInline
            controls
            onEnded={() => playing && next()}
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={current.url}
            alt={current.caption ?? `Photo of Nanna shared by ${current.uploaderName}`}
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
          />
        )}
        <figcaption className="absolute bottom-8 left-1/2 w-[min(90%,40rem)] -translate-x-1/2 rounded-2xl bg-black/60 px-6 py-3 text-center text-white backdrop-blur">
          {current.caption && <p className="text-lg">{current.caption}</p>}
          <p className="text-sm text-white/70">
            Shared by {current.uploaderName} · {index + 1} / {photos.length}
          </p>
        </figcaption>
      </figure>

      {/* Controls */}
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between p-4 transition-opacity duration-500 ${
          showUi ? "opacity-100" : "opacity-0"
        }`}
      >
        <Link
          href="/"
          className="rounded-full bg-white/15 px-5 py-2 font-semibold text-white backdrop-blur transition-colors hover:bg-white/25"
        >
          ← Home
        </Link>
        <h1 className="hidden font-display text-2xl text-white sm:block">
          Nanna&apos;s 100 Years of Aloha
        </h1>
        <div className="flex gap-2">
          <GalleryMusicPlayer />
          <button
            onClick={() => setPlaying((p) => !p)}
            className="rounded-full bg-white/15 px-5 py-2 font-semibold text-white backdrop-blur transition-colors hover:bg-white/25"
            aria-label={playing ? "Pause slideshow" : "Play slideshow"}
          >
            {playing ? "⏸ Pause" : "▶ Play"}
          </button>
          <button
            onClick={toggleFullscreen}
            className="rounded-full bg-white/15 px-5 py-2 font-semibold text-white backdrop-blur transition-colors hover:bg-white/25"
            aria-label="Toggle fullscreen"
          >
            ⛶ Fullscreen
          </button>
        </div>
      </div>

      <div
        className={`absolute inset-x-0 top-16 z-20 flex justify-center px-4 transition-opacity duration-500 sm:top-20 ${
          showUi ? "opacity-100" : "opacity-0"
        }`}
      >
        {folderTabs}
      </div>

      <button
        onClick={prev}
        aria-label="Previous photo"
        className={`absolute left-3 top-1/2 z-20 -translate-y-1/2 rounded-full bg-white/15 p-4 text-2xl text-white backdrop-blur transition-opacity duration-500 hover:bg-white/25 ${
          showUi ? "opacity-100" : "opacity-0"
        }`}
      >
        ‹
      </button>
      <button
        onClick={next}
        aria-label="Next photo"
        className={`absolute right-3 top-1/2 z-20 -translate-y-1/2 rounded-full bg-white/15 p-4 text-2xl text-white backdrop-blur transition-opacity duration-500 hover:bg-white/25 ${
          showUi ? "opacity-100" : "opacity-0"
        }`}
      >
        ›
      </button>
    </div>
  );
}
