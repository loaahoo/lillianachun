import {
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const attendingEnum = pgEnum("attending", ["yes", "no"]);
export const photoStatusEnum = pgEnum("photo_status", [
  "pending",
  "approved",
  "rejected",
]);
export const workstreamStatusEnum = pgEnum("workstream_status", [
  "not_started",
  "in_progress",
  "done",
]);
/**
 * Admin access levels:
 *  - owner:  everything, plus inviting/managing other admins
 *  - editor: can change anything in the admin portal, but not manage admins
 *  - viewer: read-only
 */
export const adminRoleEnum = pgEnum("admin_role", ["owner", "editor", "viewer"]);

/** RSVP submissions from party guests. */
export const rsvps = pgTable("rsvps", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  email: varchar("email", { length: 320 }),
  phone: varchar("phone", { length: 50 }),
  attendees: integer("attendees").notNull().default(1),
  attending: attendingEnum("attending").notNull().default("yes"),
  message: text("message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Guest-uploaded photos of Nanna. Stored in Vercel Blob; must be approved
 * by an admin before appearing publicly.
 */
export const photos = pgTable("photos", {
  id: serial("id").primaryKey(),
  uploaderName: varchar("uploader_name", { length: 200 }).notNull(),
  caption: text("caption"),
  url: text("url").notNull(),
  blobPathname: text("blob_pathname").notNull(),
  mimeType: varchar("mime_type", { length: 100 }),
  status: photoStatusEnum("status").notNull().default("pending"),
  /** Folder the photo belongs to; NULL = legacy pre-party gallery photo. */
  folderId: integer("folder_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  reviewedAt: timestamp("reviewed_at"),
});

/** Gallery folders/albums (e.g. Party Photos, Pictures with Nanna). */
export const photoFolders = pgTable("photo_folders", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  slug: varchar("slug", { length: 200 }).notNull().unique(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Admin users for the review portal (email/password auth). */
export const admins = pgTable("admins", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: varchar("name", { length: 200 }),
  role: adminRoleEnum("role").notNull().default("viewer"),
  /** 1 while the person is still using a temporary password an owner set for them. */
  mustChangePassword: integer("must_change_password").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Simple key/value site settings (e.g. requirePhotoApproval). */
export const settings = pgTable("settings", {
  key: varchar("key", { length: 100 }).primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Party-planning workstreams from the family's master event plan. */
export const workstreams = pgTable("workstreams", {
  id: serial("id").primaryKey(),
  sortOrder: integer("sort_order").notNull().default(0),
  name: varchar("name", { length: 200 }).notNull(),
  emoji: varchar("emoji", { length: 16 }),
  owner: varchar("owner", { length: 200 }),
  budget: varchar("budget", { length: 120 }),
  deadline: varchar("deadline", { length: 120 }),
  objective: text("objective"),
  status: workstreamStatusEnum("status").notNull().default("not_started"),
  isCriticalPath: integer("is_critical_path").notNull().default(0),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Individual tasks within a workstream. */
export const planTasks = pgTable("plan_tasks", {
  id: serial("id").primaryKey(),
  workstreamId: integer("workstream_id").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  label: text("label").notNull(),
  done: integer("done").notNull().default(0),
  completedBy: varchar("completed_by", { length: 200 }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Editable party expenses shown in the Planning budget tracker. */
export const budgetItems = pgTable("budget_items", {
  id: serial("id").primaryKey(),
  sortOrder: integer("sort_order").notNull().default(0),
  item: varchar("item", { length: 200 }).notNull(),
  category: varchar("category", { length: 120 }).notNull(),
  owner: varchar("owner", { length: 200 }),
  estimatedCents: integer("estimated_cents").notNull().default(0),
  actualCents: integer("actual_cents").notNull().default(0),
  paymentStatus: varchar("payment_status", { length: 30 }).notNull().default("planned"),
  notes: text("notes"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type Rsvp = typeof rsvps.$inferSelect;
export type Photo = typeof photos.$inferSelect;
export type PhotoFolder = typeof photoFolders.$inferSelect;
export type Admin = typeof admins.$inferSelect;
export type Setting = typeof settings.$inferSelect;
export type Workstream = typeof workstreams.$inferSelect;
export type PlanTask = typeof planTasks.$inferSelect;
export type BudgetItem = typeof budgetItems.$inferSelect;
