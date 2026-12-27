"use client";

import { useEffect, useMemo, useState } from "react";

interface PartyPhoto {
  id: number;
  uploaderName: string;
  caption: string | null;
  mimeType: string | null;
  url: string;
  downloadUrl: string;
}

const isVideo = (p: PartyPhoto) => !!p.mimeType?.startsWith("video/");

/**
 * Browsable grid of party-day uploads with a download button on each item,
 * so guests can find photos of themselves (especially with Nanna) and keep
 * a copy. Separate from the gallery slideshow.
 */
export default function PartyPhotosGrid() {
  const [photos, setPhotos] = useState<PartyPhoto[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<PartyPhoto | null>(null);

  useEffect(() => {
    fetch("/api/photos/party")
      .then((r) => r.json())
      .then((d) => setPhotos(d.photos ?? []))
      .catch(() => setPhotos([]))
      .finally(() => setLoaded(true));
  }, []);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return photos;
    return photos.filter(
      (p) =>
        p.uploaderName.toLowerCase().includes(q) ||
        (p.caption ?? "").toLowerCase().includes(q)
    );
  }, [photos, filter]);

  return (
    <div className="mt-14">
      <h2 className="text-center font-display text-3xl font-semibold text-lagoon-deep sm:text-4xl">
        Party Photos &amp; Videos
      </h2>
      <p className="mx-auto mt-3 max-w-xl text-center leading-relaxed text-ink/70">
        Browse everything shared from the party below. Find a photo of
        yourself or your family with Nanna, tap it to see it big, and use the
        download button to keep a copy.
      </p>

      {photos.length > 0 && (
        <div className="mx-auto mt-6 max-w-md">
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search by name…"
            className="w-full rounded-full border border-ocean/30 bg-white/80 px-5 py-2.5 text-center outline-none focus:border-hibiscus"
          />
        </div>
      )}

      {!loaded ? (
        <p className="mt-10 text-center text-ink/60">Loading party photos…</p>
      ) : photos.length === 0 ? (
        <p className="mx-auto mt-10 max-w-md rounded-3xl border-2 border-dashed border-palm/40 bg-white/70 p-8 text-center text-ink/70">
          No party photos yet. As guests upload theirs, and the photos taken
          with Nanna are added, they will appear here for everyone to browse
          and download.
        </p>
      ) : visible.length === 0 ? (
        <p className="mt-10 text-center text-ink/60">
          Nothing matches “{filter}” yet.
        </p>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((p) => (
            <figure
              key={p.id}
              className="overflow-hidden rounded-2xl bg-white/80 shadow-sm"
            >
              <button
                type="button"
                onClick={() => setSelected(p)}
                className="relative block aspect-square w-full"
                aria-label={`View ${isVideo(p) ? "video" : "photo"} from ${p.uploaderName}`}
              >
                {isVideo(p) ? (
                  <>
                    <video
                      src={p.url}
                      preload="metadata"
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-xl text-white">
                        ▶
                      </span>
                    </span>
                  </>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.url}
                    alt={p.caption ?? `Party photo from ${p.uploaderName}`}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                )}
              </button>
              <figcaption className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 truncate text-xs text-ink/60">
                  {p.uploaderName}
                </span>
                <a
                  href={p.downloadUrl}
                  download
                  className="shrink-0 rounded-full bg-ocean px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-ocean-deep"
                >
                  Download
                </a>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4"
          onClick={() => setSelected(null)}
        >
          {isVideo(selected) ? (
            <video
              src={selected.url}
              controls
              autoPlay
              playsInline
              className="max-h-[78vh] w-auto max-w-full rounded-xl"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={selected.url}
              alt={selected.caption ?? `Party photo from ${selected.uploaderName}`}
              className="max-h-[78vh] w-auto max-w-full rounded-xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          )}
          <div
            className="mt-4 flex items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <a
              href={selected.downloadUrl}
              download
              className="rounded-full bg-hibiscus px-6 py-2.5 font-semibold text-white transition-colors hover:bg-hibiscus/85"
            >
              Download this {isVideo(selected) ? "video" : "photo"}
            </a>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-full bg-white/15 px-6 py-2.5 font-semibold text-white transition-colors hover:bg-white/25"
            >
              Close
            </button>
          </div>
          <p className="mt-3 text-sm text-white/70">
            Shared by {selected.uploaderName}
          </p>
        </div>
      )}
    </div>
  );
}
