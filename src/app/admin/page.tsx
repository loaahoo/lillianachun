"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import AccountPanel from "@/components/AccountPanel";
import AdminBulkUpload from "@/components/AdminBulkUpload";
import BudgetAdmin from "@/components/BudgetAdmin";
import ContributionAdmin from "@/components/ContributionAdmin";
import MusicAdmin from "@/components/MusicAdmin";
import TeamAdmin from "@/components/TeamAdmin";

interface AdminPhoto {
  id: number;
  uploaderName: string;
  caption: string | null;
  url: string;
  status: "pending" | "approved" | "rejected";
  folderId: number | null;
  createdAt: string;
}

interface AdminRsvp {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  attendees: number;
  attending: "yes" | "no";
  message: string | null;
  createdAt: string;
}

type Tab =
  | "bulk"
  | "pending"
  | "approved"
  | "rejected"
  | "rsvps"
  | "budget"
  | "music"
  | "event"
  | "team"
  | "account";

type RsvpSortKey = "name" | "contact" | "attending" | "attendees" | "message" | "createdAt";

/** The signed-in admin, as returned by /api/admin/me. */
interface AdminMe {
  adminId: number;
  email: string;
  name: string | null;
  role: "owner" | "editor" | "viewer";
  mustChangePassword: boolean;
}

const ROLE_LABEL: Record<AdminMe["role"], string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "View only",
};

function AdminHeader({ me, onLogout }: { me: AdminMe | null; onLogout: () => void }) {
  return (
    <header className="border-b border-[color:var(--sand-deep)] bg-white/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h1 className="font-display text-2xl text-ocean-deep">Family Admin</h1>
        <div className="flex flex-wrap items-center gap-2">
          {me && (
            <span className="text-sm text-ink/70">
              {me.name || me.email}
              <span className="ml-2 rounded-full bg-ocean/10 px-2.5 py-0.5 text-xs font-bold text-ocean-deep">
                {ROLE_LABEL[me.role]}
              </span>
            </span>
          )}
          <Link
            href="/"
            className="rounded-full px-4 py-1.5 text-sm font-semibold text-ink hover:bg-sand-deep"
          >
            View site
          </Link>
          <button
            onClick={onLogout}
            className="rounded-full bg-ink/10 px-4 py-1.5 text-sm font-semibold text-ink transition-colors hover:bg-ink/20"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}

function RsvpSortHeader({
  label,
  sortKey,
  sort,
  onToggle,
}: {
  label: string;
  sortKey: RsvpSortKey;
  sort: { key: RsvpSortKey; dir: "asc" | "desc" };
  onToggle: (key: RsvpSortKey) => void;
}) {
  const active = sort.key === sortKey;
  return (
    <th
      className="px-4 py-3"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() => onToggle(sortKey)}
        className={`inline-flex items-center gap-1 font-bold uppercase tracking-wide transition-colors hover:text-ocean-deep ${
          active ? "text-ocean-deep" : ""
        }`}
      >
        {label}
        <span aria-hidden="true" className="text-[10px]">
          {active ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}
        </span>
      </button>
    </th>
  );
}

interface EventDetailsForm {
  date: string;
  time: string;
  venue: string;
  address: string;
  location: string;
  guests: string;
}

export default function AdminPage() {
  const router = useRouter();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [me, setMe] = useState<AdminMe | null>(null);
  const [photos, setPhotos] = useState<AdminPhoto[]>([]);
  const [folders, setFolders] = useState<{ id: number; name: string }[]>([]);
  const [rsvps, setRsvps] = useState<AdminRsvp[]>([]);
  const [totalGuests, setTotalGuests] = useState(0);
  const [tab, setTab] = useState<Tab>("pending");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [requireApproval, setRequireApproval] = useState<boolean | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [approveAllState, setApproveAllState] = useState<"idle" | "confirm" | "working">("idle");
  const [eventForm, setEventForm] = useState<EventDetailsForm | null>(null);
  const [eventSaving, setEventSaving] = useState(false);
  const [eventSavedAt, setEventSavedAt] = useState<number | null>(null);
  const [eventError, setEventError] = useState("");
  const [editingRsvpId, setEditingRsvpId] = useState<number | null>(null);
  const [rsvpForm, setRsvpForm] = useState<{
    name: string;
    email: string;
    phone: string;
    attendees: number;
    attending: "yes" | "no";
    message: string;
  } | null>(null);
  const [rsvpSaving, setRsvpSaving] = useState(false);
  const [rsvpError, setRsvpError] = useState("");
  const [confirmDeleteRsvpId, setConfirmDeleteRsvpId] = useState<number | null>(null);
  const [rsvpDeleting, setRsvpDeleting] = useState(false);
  const [rsvpDeleteError, setRsvpDeleteError] = useState("");
  // Newest first, matching the order the API returns.
  const [rsvpSort, setRsvpSort] = useState<{ key: RsvpSortKey; dir: "asc" | "desc" }>({
    key: "createdAt",
    dir: "desc",
  });

  const toggleRsvpSort = (key: RsvpSortKey) => {
    setRsvpSort((prev) => {
      if (prev.key === key) {
        return { key, dir: prev.dir === "asc" ? "desc" : "asc" };
      }
      // First click on a column: A-Z / smallest first, except Received (newest first).
      return { key, dir: key === "createdAt" ? "desc" : "asc" };
    });
  };

  const startEditRsvp = (r: AdminRsvp) => {
    setEditingRsvpId(r.id);
    setConfirmDeleteRsvpId(null);
    setRsvpError("");
    setRsvpForm({
      name: r.name,
      email: r.email ?? "",
      phone: r.phone ?? "",
      attendees: r.attendees,
      attending: r.attending,
      message: r.message ?? "",
    });
  };

  const cancelEditRsvp = () => {
    setEditingRsvpId(null);
    setRsvpForm(null);
    setRsvpError("");
  };

  const saveRsvp = async () => {
    if (editingRsvpId == null || !rsvpForm) return;
    setRsvpSaving(true);
    setRsvpError("");
    try {
      const res = await fetch("/api/admin/rsvps", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingRsvpId,
          name: rsvpForm.name,
          email: rsvpForm.email || null,
          phone: rsvpForm.phone || null,
          attendees: rsvpForm.attendees,
          attending: rsvpForm.attending,
          message: rsvpForm.message || null,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRsvpError(d.error || "Could not save changes.");
        return;
      }
      const updated = d.rsvp as AdminRsvp;
      setRsvps((prev) => {
        const next = prev.map((r) => (r.id === updated.id ? updated : r));
        setTotalGuests(
          next.filter((r) => r.attending === "yes").reduce((s, r) => s + r.attendees, 0),
        );
        return next;
      });
      cancelEditRsvp();
    } catch {
      setRsvpError("Network error — please try again.");
    } finally {
      setRsvpSaving(false);
    }
  };

  const deleteRsvp = async (id: number) => {
    if (rsvpDeleting) return;
    setRsvpDeleting(true);
    setRsvpDeleteError("");
    setConfirmDeleteRsvpId(null);
    const prev = rsvps;
    const recalcTotal = (list: AdminRsvp[]) =>
      list.filter((r) => r.attending === "yes").reduce((s, r) => s + r.attendees, 0);
    const next = prev.filter((r) => r.id !== id);
    setRsvps(next);
    setTotalGuests(recalcTotal(next));
    try {
      const res = await fetch(`/api/admin/rsvps?id=${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error();
    } catch {
      setRsvps(prev);
      setTotalGuests(recalcTotal(prev));
      setRsvpDeleteError("Could not delete that RSVP — please try again.");
    } finally {
      setRsvpDeleting(false);
    }
  };

  const load = useCallback(async () => {
    try {
      setDataLoading(true);
      setLoadError("");
      const meRes = await fetch("/api/admin/me", { credentials: "include" });
      const meBody = await meRes.json().catch(() => ({ admin: null }));
      if (!meBody?.admin) {
        setAuthed(false);
        return;
      }
      setMe(meBody.admin);
      setAuthed(true);
      // Someone on a temporary password only sees the "choose a password" screen.
      if (meBody.admin.mustChangePassword) return;
      const [photosRes, foldersRes, rsvpsRes, settingsRes, eventRes] = await Promise.all([
        fetch("/api/admin/photos", { credentials: "include" }),
        fetch("/api/admin/folders", { credentials: "include" }).catch(() => null),
        fetch("/api/admin/rsvps", { credentials: "include" }),
        fetch("/api/admin/settings", { credentials: "include" }),
        fetch("/api/admin/event", { credentials: "include" }),
      ]);
      if (!photosRes.ok || !rsvpsRes.ok) {
        setLoadError("Some data failed to load. Please refresh the page.");
      }
      if (photosRes.ok) {
        const d = await photosRes.json().catch(() => ({ photos: [] }));
        setPhotos(d.photos ?? []);
      }
      if (foldersRes?.ok) {
        const d = await foldersRes.json().catch(() => ({ folders: [] }));
        setFolders(d.folders ?? []);
      }
      if (rsvpsRes.ok) {
        const d = await rsvpsRes.json().catch(() => ({ rsvps: [], totalGuests: 0 }));
        setRsvps(d.rsvps ?? []);
        setTotalGuests(d.totalGuests ?? 0);
      }
      if (settingsRes.ok) {
        const d = await settingsRes.json().catch(() => ({}));
        if (typeof d.requirePhotoApproval === "boolean") {
          setRequireApproval(d.requirePhotoApproval);
        }
      }
      if (eventRes.ok) {
        const d = await eventRes.json().catch(() => null);
        if (d && typeof d.date === "string") {
          setEventForm({
            date: d.date ?? "",
            time: d.time ?? "",
            venue: d.venue ?? "",
            address: d.address ?? "",
            location: d.location ?? "",
            guests: d.guests ?? "",
          });
        }
      }
    } catch (err) {
      console.error("Admin load failed:", err);
      // On unexpected failure, send back to login rather than hanging.
      setAuthed(false);
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (authed === false) router.push("/admin/login");
  }, [authed, router]);

  async function review(photoId: number, status: "approved" | "rejected" | "pending") {
    setBusyId(photoId);
    // Optimistic update
    const prevPhotos = photos;
    setPhotos((p) => p.map((ph) => (ph.id === photoId ? { ...ph, status } : ph)));
    try {
      const res = await fetch("/api/admin/photos/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoId, status }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setPhotos(prevPhotos);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleApproval() {
    if (requireApproval === null || toggleBusy) return;
    const next = !requireApproval;
    setToggleBusy(true);
    setRequireApproval(next); // optimistic
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requirePhotoApproval: next }),
      });
      if (!res.ok) throw new Error();
      const d = await res.json();
      setRequireApproval(d.requirePhotoApproval);
    } catch {
      setRequireApproval(!next); // rollback
    } finally {
      setToggleBusy(false);
    }
  }

  async function approveAll() {
    if (approveAllState === "idle") {
      setApproveAllState("confirm");
      return;
    }
    if (approveAllState !== "confirm") return;
    setApproveAllState("working");
    const prevPhotos = photos;
    // Optimistic: mark all pending as approved
    setPhotos((p) => p.map((ph) => (ph.status === "pending" ? { ...ph, status: "approved" } : ph)));
    try {
      const res = await fetch("/api/admin/photos/approve-all", { method: "POST" });
      if (!res.ok) throw new Error();
    } catch {
      setPhotos(prevPhotos);
    } finally {
      setApproveAllState("idle");
    }
  }

  async function saveEventDetails() {
    if (!eventForm || eventSaving) return;
    setEventSaving(true);
    setEventError("");
    try {
      const res = await fetch("/api/admin/event", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(eventForm),
      });
      if (!res.ok) throw new Error();
      const d = await res.json();
      if (d.details) setEventForm(d.details);
      setEventSavedAt(Date.now());
    } catch {
      setEventError("Could not save. Please try again.");
    } finally {
      setEventSaving(false);
    }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/");
  }

  if (authed === null || (authed && dataLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-sand">
        <p className="animate-pulse font-display text-2xl text-ocean-deep">Loading…</p>
      </div>
    );
  }
  if (authed === false) return null;

  if (me?.mustChangePassword) {
    return (
      <div className="min-h-screen bg-sand">
        <AdminHeader me={me} onLogout={logout} />
        <main className="mx-auto max-w-6xl px-4 py-8">
          <AccountPanel forced onChanged={load} />
        </main>
      </div>
    );
  }

  // Fail closed: anything other than a confirmed owner/editor is treated as view-only.
  const isOwner = me?.role === "owner";
  const canEdit = isOwner || me?.role === "editor";

  const counts = {
    pending: photos.filter((p) => p.status === "pending").length,
    approved: photos.filter((p) => p.status === "approved").length,
    rejected: photos.filter((p) => p.status === "rejected").length,
  };
  const shown = tab === "pending" || tab === "approved" || tab === "rejected"
    ? photos.filter((p) => p.status === tab)
    : [];

  const sortedRsvps = [...rsvps].sort((a, b) => {
    const dir = rsvpSort.dir === "asc" ? 1 : -1;
    switch (rsvpSort.key) {
      case "name":
        return dir * a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      case "contact":
        return (
          dir *
          (a.email ?? a.phone ?? "").localeCompare(b.email ?? b.phone ?? "", undefined, {
            sensitivity: "base",
          })
        );
      case "attending":
        return dir * a.attending.localeCompare(b.attending);
      case "attendees":
        return dir * (a.attendees - b.attendees);
      case "message":
        return (
          dir *
          (a.message ?? "").localeCompare(b.message ?? "", undefined, { sensitivity: "base" })
        );
      case "createdAt":
        return dir * (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }
  });

  const tabs: [Tab, string][] = [
    ["bulk", "📁 Folders & Bulk Upload"],
    ["pending", `Pending (${counts.pending})`],
    ["approved", `Approved (${counts.approved})`],
    ["rejected", `Rejected (${counts.rejected})`],
    ["rsvps", `RSVPs (${rsvps.length})`],
    ["budget", "💰 Budget"],
    ["music", "🎵 Gallery Music"],
    ["event", "🎉 Event Details"],
    ...(isOwner ? ([["team", "👥 Team"]] as [Tab, string][]) : []),
    ["account", "🔑 My Account"],
  ];

  return (
    <div className="min-h-screen bg-sand">
      <AdminHeader me={me} onLogout={logout} />

      <main className="mx-auto max-w-6xl px-4 py-8">
        {loadError && (
          <p className="mb-4 rounded-2xl bg-hibiscus/10 px-4 py-3 text-sm font-semibold text-hibiscus">
            {loadError}
          </p>
        )}

        {!canEdit && (
          <p className="mb-4 rounded-2xl bg-ocean/10 px-4 py-3 text-sm font-semibold text-ocean-deep">
            👀 You have view-only access. You can look at everything here, but you can&rsquo;t make changes.
          </p>
        )}

        {/* Photo approval requirement toggle */}
        <div className="mb-6 flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-bold text-ink">Require approval for new photos</p>
            <p className="text-sm text-ink/60">
              {requireApproval === false
                ? "OFF — new uploads go straight to the gallery without review."
                : "ON — new uploads wait in Pending until you approve them."}
            </p>
          </div>
          <button
            role="switch"
            aria-checked={requireApproval === true}
            onClick={toggleApproval}
            disabled={!canEdit || requireApproval === null || toggleBusy}
            className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
              requireApproval ? "bg-palm" : "bg-ink/25"
            }`}
          >
            <span
              className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
                requireApproval ? "left-7" : "left-1"
              }`}
            />
            <span className="sr-only">Toggle photo approval requirement</span>
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {tabs.map(([t, label]) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-full px-5 py-2 text-sm font-bold transition-colors ${
                tab === t ? "bg-ocean text-white" : "bg-white text-ink hover:bg-sand-deep"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "bulk" && <AdminBulkUpload readOnly={!canEdit} onUploaded={load} />}

        {/* Photo review */}
        {(tab === "pending" || tab === "approved" || tab === "rejected") && (
          <div className="mt-6">
            {canEdit && tab === "pending" && counts.pending > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <button
                  onClick={approveAll}
                  disabled={approveAllState === "working"}
                  className={`rounded-full px-6 py-2.5 text-sm font-bold text-white transition-colors disabled:opacity-60 ${
                    approveAllState === "confirm"
                      ? "bg-hibiscus hover:bg-hibiscus/90"
                      : "bg-palm hover:bg-palm/90"
                  }`}
                >
                  {approveAllState === "working"
                    ? "Approving…"
                    : approveAllState === "confirm"
                      ? `Yes, approve all ${counts.pending} photos ✓`
                      : `✓ Approve all ${counts.pending} pending`}
                </button>
                {approveAllState === "confirm" && (
                  <button
                    onClick={() => setApproveAllState("idle")}
                    className="rounded-full bg-ink/10 px-5 py-2.5 text-sm font-bold text-ink transition-colors hover:bg-ink/20"
                  >
                    Cancel
                  </button>
                )}
              </div>
            )}
            {shown.length === 0 ? (
              <p className="rounded-2xl bg-white/70 p-10 text-center text-ink/60">
                {tab === "pending"
                  ? "No photos waiting for review. 🎉"
                  : `No ${tab} photos yet.`}
              </p>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {shown.map((p) => (
                  <div key={p.id} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.url}
                      alt={p.caption ?? `Photo from ${p.uploaderName}`}
                      className="h-52 w-full object-cover"
                      loading="lazy"
                    />
                    <div className="p-4">
                      <p className="font-bold">{p.uploaderName}</p>
                      {p.folderId != null && (
                        <p className="mt-1 inline-block rounded-full bg-ocean/10 px-2.5 py-0.5 text-xs font-bold text-ocean-deep">
                          📁 {folders.find((f) => f.id === p.folderId)?.name ?? "Folder"}
                        </p>
                      )}
                      {p.caption && <p className="mt-1 text-sm text-ink/70">{p.caption}</p>}
                      <p className="mt-1 text-xs text-ink/50">
                        {new Date(p.createdAt).toLocaleString()}
                      </p>
                      {canEdit && (
                      <div className="mt-3 flex gap-2">
                        {p.status !== "approved" && (
                          <button
                            onClick={() => review(p.id, "approved")}
                            disabled={busyId === p.id}
                            className="flex-1 rounded-full bg-palm px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-palm/90 disabled:opacity-60"
                          >
                            ✓ Approve
                          </button>
                        )}
                        {p.status !== "rejected" && (
                          <button
                            onClick={() => review(p.id, "rejected")}
                            disabled={busyId === p.id}
                            className="flex-1 rounded-full bg-hibiscus px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-hibiscus/90 disabled:opacity-60"
                          >
                            ✕ Reject
                          </button>
                        )}
                        {p.status !== "pending" && (
                          <button
                            onClick={() => review(p.id, "pending")}
                            disabled={busyId === p.id}
                            className="rounded-full bg-ink/10 px-4 py-2 text-sm font-bold text-ink transition-colors hover:bg-ink/20 disabled:opacity-60"
                          >
                            ↺
                          </button>
                        )}
                      </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "budget" && (
          <>
            <BudgetAdmin readOnly={!canEdit} />
            <ContributionAdmin readOnly={!canEdit} />
          </>
        )}

        {tab === "music" && <MusicAdmin readOnly={!canEdit} />}

        {tab === "team" && isOwner && <TeamAdmin />}

        {tab === "account" && <AccountPanel />}

        {/* RSVP list */}
        {tab === "rsvps" && (
          <div className="mt-6">
            <div className="mb-4 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl bg-white p-5 text-center shadow-sm">
                <p className="text-3xl font-black text-ocean-deep">{totalGuests}</p>
                <p className="text-sm text-ink/60">Total guests attending</p>
              </div>
              <div className="rounded-2xl bg-white p-5 text-center shadow-sm">
                <p className="text-3xl font-black text-palm">
                  {rsvps.filter((r) => r.attending === "yes").length}
                </p>
                <p className="text-sm text-ink/60">Yes responses</p>
              </div>
              <div className="rounded-2xl bg-white p-5 text-center shadow-sm">
                <p className="text-3xl font-black text-hibiscus">
                  {rsvps.filter((r) => r.attending === "no").length}
                </p>
                <p className="text-sm text-ink/60">Regrets</p>
              </div>
            </div>
            {rsvpDeleteError && (
              <p className="mb-4 rounded-2xl bg-hibiscus/10 px-4 py-3 text-sm font-semibold text-hibiscus">
                {rsvpDeleteError}
              </p>
            )}
            {rsvps.length === 0 ? (
              <p className="rounded-2xl bg-white/70 p-10 text-center text-ink/60">
                No RSVPs yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
                <table className="w-full min-w-[42rem] text-left text-sm">
                  <thead className="border-b border-[color:var(--sand-deep)] text-xs uppercase text-ink/60">
                    <tr>
                      <RsvpSortHeader label="Name" sortKey="name" sort={rsvpSort} onToggle={toggleRsvpSort} />
                      <RsvpSortHeader label="Contact" sortKey="contact" sort={rsvpSort} onToggle={toggleRsvpSort} />
                      <RsvpSortHeader label="Attending" sortKey="attending" sort={rsvpSort} onToggle={toggleRsvpSort} />
                      <RsvpSortHeader label="Guests" sortKey="attendees" sort={rsvpSort} onToggle={toggleRsvpSort} />
                      <RsvpSortHeader label="Note" sortKey="message" sort={rsvpSort} onToggle={toggleRsvpSort} />
                      <RsvpSortHeader label="Received" sortKey="createdAt" sort={rsvpSort} onToggle={toggleRsvpSort} />
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedRsvps.map((r) =>
                      editingRsvpId === r.id && rsvpForm ? (
                        <tr key={r.id} className="border-b border-[color:var(--sand-deep)]/60 bg-sand/40 last:border-0">
                          <td className="px-4 py-3">
                            <input
                              value={rsvpForm.name}
                              onChange={(e) => setRsvpForm({ ...rsvpForm, name: e.target.value })}
                              className="w-32 rounded-lg border border-[color:var(--sand-deep)] px-2 py-1.5 text-sm"
                              placeholder="Name"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-1.5">
                              <input
                                value={rsvpForm.email}
                                onChange={(e) => setRsvpForm({ ...rsvpForm, email: e.target.value })}
                                className="w-40 rounded-lg border border-[color:var(--sand-deep)] px-2 py-1.5 text-sm"
                                placeholder="Email"
                              />
                              <input
                                value={rsvpForm.phone}
                                onChange={(e) => setRsvpForm({ ...rsvpForm, phone: e.target.value })}
                                className="w-40 rounded-lg border border-[color:var(--sand-deep)] px-2 py-1.5 text-sm"
                                placeholder="Phone"
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={rsvpForm.attending}
                              onChange={(e) =>
                                setRsvpForm({ ...rsvpForm, attending: e.target.value as "yes" | "no" })
                              }
                              className="rounded-lg border border-[color:var(--sand-deep)] px-2 py-1.5 text-sm"
                            >
                              <option value="yes">Yes</option>
                              <option value="no">No</option>
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="number"
                              min={0}
                              max={50}
                              value={rsvpForm.attendees}
                              onChange={(e) =>
                                setRsvpForm({ ...rsvpForm, attendees: Number(e.target.value) })
                              }
                              className="w-16 rounded-lg border border-[color:var(--sand-deep)] px-2 py-1.5 text-sm"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <input
                              value={rsvpForm.message}
                              onChange={(e) => setRsvpForm({ ...rsvpForm, message: e.target.value })}
                              className="w-36 rounded-lg border border-[color:var(--sand-deep)] px-2 py-1.5 text-sm"
                              placeholder="Note"
                            />
                          </td>
                          <td className="px-4 py-3 text-ink/50">
                            {new Date(r.createdAt).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-1.5">
                              <button
                                onClick={saveRsvp}
                                disabled={rsvpSaving}
                                className="rounded-full bg-palm px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-palm/85 disabled:opacity-50"
                              >
                                {rsvpSaving ? "Saving…" : "Save"}
                              </button>
                              <button
                                onClick={cancelEditRsvp}
                                disabled={rsvpSaving}
                                className="rounded-full border border-ink/20 px-4 py-1.5 text-xs font-bold text-ink/70 transition-colors hover:bg-ink/5"
                              >
                                Cancel
                              </button>
                              {rsvpError && (
                                <p className="max-w-[10rem] text-xs text-hibiscus">{rsvpError}</p>
                              )}
                            </div>
                          </td>
                        </tr>
                      ) : (
                        <tr key={r.id} className="border-b border-[color:var(--sand-deep)]/60 last:border-0">
                          <td className="px-4 py-3 font-semibold">{r.name}</td>
                          <td className="px-4 py-3 text-ink/70">
                            {[r.email, r.phone].filter(Boolean).join(" · ") || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                r.attending === "yes"
                                  ? "bg-palm/10 text-palm"
                                  : "bg-hibiscus/10 text-hibiscus"
                              }`}
                            >
                              {r.attending === "yes" ? "Yes" : "No"}
                            </span>
                          </td>
                          <td className="px-4 py-3">{r.attending === "yes" ? r.attendees : "—"}</td>
                          <td className="max-w-xs px-4 py-3 text-ink/70">{r.message || "—"}</td>
                          <td className="px-4 py-3 text-ink/50">
                            {new Date(r.createdAt).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3">
                            {canEdit && (
                              <div className="flex items-center gap-2">
                                {confirmDeleteRsvpId === r.id ? (
                                  <>
                                    <button
                                      onClick={() => deleteRsvp(r.id)}
                                      disabled={rsvpDeleting}
                                      className="rounded-full bg-hibiscus px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-hibiscus/90 disabled:opacity-60"
                                    >
                                      {rsvpDeleting ? "Deleting…" : "Confirm delete"}
                                    </button>
                                    <button
                                      onClick={() => setConfirmDeleteRsvpId(null)}
                                      disabled={rsvpDeleting}
                                      className="rounded-full border border-ink/20 px-4 py-1.5 text-xs font-bold text-ink/70 transition-colors hover:bg-ink/5 disabled:opacity-60"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => startEditRsvp(r)}
                                      className="rounded-full border border-ocean/40 px-4 py-1.5 text-xs font-bold text-ocean transition-colors hover:bg-ocean hover:text-white"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      onClick={() => setConfirmDeleteRsvpId(r.id)}
                                      title={`Delete RSVP from ${r.name}`}
                                      aria-label={`Delete RSVP from ${r.name}`}
                                      className="rounded-full p-2 text-hibiscus transition-colors hover:bg-hibiscus/10"
                                    >
                                      <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                      >
                                        <path d="M3 6h18" />
                                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                                        <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                        <line x1="10" x2="10" y1="11" y2="17" />
                                        <line x1="14" x2="14" y1="11" y2="17" />
                                      </svg>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Event details editor */}
        {tab === "event" && (
          <div className="mt-6 max-w-2xl">
            <div className="rounded-2xl bg-white p-6 shadow-sm sm:p-8">
              <h2 className="font-display text-2xl text-ocean-deep">Party Details</h2>
              <p className="mt-1 text-sm text-ink/60">
                These appear on the homepage, RSVP page, schedule, and footer.
                Changes go live the moment you save.
              </p>
              {eventForm ? (
                <div className="mt-6 grid gap-4">
                  {(
                    [
                      ["date", "Date", "e.g. Sunday, December 27, 2026"],
                      ["time", "Time", "e.g. 11:00 AM – 3:00 PM"],
                      ["venue", "Venue name", "e.g. Harry & Jeanette Weinberg Memorial Hall"],
                      ["address", "Address", "e.g. 2685 N Nimitz Hwy, Honolulu, HI 96819"],
                      ["location", "Area / short location", "e.g. Honolulu, Hawaii"],
                      ["guests", "Who's invited", "e.g. About 200 family & friends"],
                    ] as [keyof EventDetailsForm, string, string][]
                  ).map(([field, label, placeholder]) => (
                    <div key={field}>
                      <label
                        htmlFor={`event-${field}`}
                        className="mb-1 block text-sm font-bold text-ink"
                      >
                        {label}
                      </label>
                      <input
                        id={`event-${field}`}
                        type="text"
                        disabled={!canEdit}
                        value={eventForm[field]}
                        onChange={(e) =>
                          setEventForm((f) => (f ? { ...f, [field]: e.target.value } : f))
                        }
                        placeholder={placeholder}
                        className="w-full rounded-xl border border-[color:var(--sand-deep)] bg-white px-4 py-2.5 outline-none ring-ocean/40 focus:ring-2"
                      />
                    </div>
                  ))}
                  {canEdit && (
                  <div className="mt-2 flex items-center gap-3">
                    <button
                      onClick={saveEventDetails}
                      disabled={eventSaving}
                      className="rounded-full bg-ocean px-8 py-3 font-bold text-white transition-colors hover:bg-ocean-deep disabled:opacity-60"
                    >
                      {eventSaving ? "Saving…" : "Save details"}
                    </button>
                    {eventSavedAt && !eventSaving && !eventError && (
                      <span className="text-sm font-semibold text-palm">✓ Saved — live on the site</span>
                    )}
                    {eventError && (
                      <span className="text-sm font-semibold text-hibiscus">{eventError}</span>
                    )}
                  </div>
                  )}
                </div>
              ) : (
                <p className="mt-6 text-ink/60">Loading current details…</p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
