import { boolean, char, check, integer, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const coreSchema = pgSchema("platform");

export const users = coreSchema.table("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  check("users_email_normalized", sql`${table.email} = lower(btrim(${table.email})) AND char_length(${table.email}) BETWEEN 3 AND 254`),
  check("users_name_length", sql`char_length(btrim(${table.name})) BETWEEN 1 AND 120`),
  check("users_password_phc", sql`${table.passwordHash} LIKE '$argon2id$%'`),
]);

export const organizations = coreSchema.table("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  kind: text("kind"),
});

export const roles = coreSchema.table("roles", {
  key: text("key").primaryKey(),
});

export const permissions = coreSchema.table("permissions", {
  key: text("key").primaryKey(),
});

export const rolePermissions = coreSchema.table("role_permissions", {
  roleKey: text("role_key").notNull().references(() => roles.key),
  permissionKey: text("permission_key").notNull().references(() => permissions.key),
}, (table) => [primaryKey({ columns: [table.roleKey, table.permissionKey] })]);

export const memberships = coreSchema.table("memberships", {
  userId: uuid("user_id").notNull().references(() => users.id),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  roleKey: text("role_key").notNull().references(() => roles.key),
  isActive: boolean("is_active").default(true).notNull(),
}, (table) => [primaryKey({ columns: [table.userId, table.organizationId] })]);

export const sessions = coreSchema.table("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id),
  organizationId: uuid("organization_id").references(() => organizations.id),
  tokenHash: char("token_hash", { length: 64 }).notNull().unique(),
  csrfTokenHash: char("csrf_token_hash", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (table) => [
  check("sessions_expiration", sql`${table.expiresAt} > ${table.createdAt}`),
  check("sessions_revocation", sql`${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.createdAt}`),
  check("sessions_hashes", sql`${table.tokenHash} ~ '^[a-f0-9]{64}$' AND ${table.csrfTokenHash} ~ '^[a-f0-9]{64}$'`),
]);


export const platformAdministrators = coreSchema.table("platform_administrators", {
  userId: uuid("user_id").primaryKey().references(() => users.id),
});

export const loginLimits = coreSchema.table("login_limits", {
  keyHash: text("key_hash").primaryKey(),
  attempts: integer("attempts").notNull(),
  openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
});

export const legacyAccountImports = coreSchema.table("legacy_account_imports", {
  userId: uuid("user_id").primaryKey().references(() => users.id),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  importedAt: timestamp("imported_at", { withTimezone: true }).defaultNow().notNull(),
});
