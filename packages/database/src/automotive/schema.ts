import { bigint, boolean, integer, jsonb, pgSchema, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const automotiveSchema = pgSchema("platform");
const instant = (name: string) => timestamp(name, { withTimezone: true });

export const vehicleCategories = automotiveSchema.table("vehicle_categories", {
  key: text("key").primaryKey(),
  label: text("label").notNull(),
  requiresBody: boolean("requires_body").notNull().default(false),
  requiresDisplacement: boolean("requires_displacement").notNull().default(false),
});

const organization = () => uuid("organization_id").notNull();
const catalogFields = () => ({
  organizationId: organization(),
  id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(),
  normalizedName: text("normalized_name").notNull(),
  active: boolean("active").notNull().default(true),
});

export const vehicleBrands = automotiveSchema.table("vehicle_brands", catalogFields(),
  (t) => [primaryKey({ columns: [t.organizationId, t.id] })]);
export const vehicleModels = automotiveSchema.table("vehicle_models", {
  ...catalogFields(), brandId: uuid("brand_id").notNull(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.id] })]);
export const vehicleModelCategories = automotiveSchema.table("vehicle_model_categories", {
  organizationId: organization(), modelId: uuid("model_id").notNull(), category: text("category_key").notNull(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.modelId, t.category] })]);
export const vehicleFeatures = automotiveSchema.table("vehicle_features", {
  ...catalogFields(), category: text("category_key"),
}, (t) => [primaryKey({ columns: [t.organizationId, t.id] })]);

export const vehicles = automotiveSchema.table("vehicles", {
  organizationId: organization(),
  id: uuid("id").notNull().defaultRandom(),
  stockCode: text("stock_code").notNull(),
  slug: text("slug"),
  category: text("category_key"),
  brandId: uuid("brand_id"),
  modelId: uuid("model_id"),
  version: text("version"),
  manufactureYear: smallint("manufacture_year"),
  modelYear: smallint("model_year"),
  mileage: integer("mileage"),
  price: bigint("price_cents", { mode: "number" }),
  color: text("color"),
  fuel: text("fuel"),
  transmission: text("transmission"),
  engine: text("engine"),
  description: text("description"),
  bodyType: text("body_type"),
  doors: smallint("doors"),
  displacementCc: integer("displacement_cc"),
  licensePlate: text("license_plate"),
  status: text("commercial_status", { enum: ["available", "reserved", "sold"] }).notNull().default("available"),
  publication: text("publication_status", { enum: ["draft", "published", "hidden"] }).notNull().default("draft"),
  featured: boolean("featured").notNull().default(false),
  coverId: uuid("cover_id"),
  revision: integer("revision").notNull().default(1),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
  publishedAt: instant("published_at"),
  soldAt: instant("sold_at"),
  archivedAt: instant("archived_at"),
}, (t) => [primaryKey({ columns: [t.organizationId, t.id] })]);

const vehicleReference = () => ({ organizationId: organization(), vehicleId: uuid("vehicle_id").notNull() });
export const vehicleVerifiedCovers = automotiveSchema.table("vehicle_verified_covers", {
  ...vehicleReference(),
  id: uuid("id").notNull().defaultRandom(),
  src: text("src").notNull(),
  alt: text("alt").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.vehicleId, t.id] })]);
export const vehicleFeatureLinks = automotiveSchema.table("vehicle_feature_links", {
  ...vehicleReference(), featureId: uuid("feature_id").notNull(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.vehicleId, t.featureId] })]);
export const vehicleEvents = automotiveSchema.table("vehicle_events", {
  ...vehicleReference(),
  id: uuid("id").primaryKey().defaultRandom(),
  actorId: uuid("actor_id").notNull(),
  event: text("event_type").notNull(),
  previousState: jsonb("previous_state"),
  newState: jsonb("new_state").notNull(),
  reason: text("reason"),
  createdAt: instant("created_at").notNull().defaultNow(),
});

export const vehiclePhotographs = automotiveSchema.table("vehicle_photographs", {
  ...vehicleReference(),
  id: uuid("id").notNull(),
  displayOrder: integer("display_order").notNull(),
  uploadedBy: uuid("uploaded_by").notNull(),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.vehicleId, t.id] })]);

export const vehiclePhotoVariants = automotiveSchema.table("vehicle_photo_variants", {
  ...vehicleReference(),
  photographId: uuid("photograph_id").notNull(),
  variant: text("variant", { enum: ["main", "medium", "thumb"] }).notNull(),
  storageKey: text("storage_key").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  byteSize: integer("byte_size").notNull(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.vehicleId, t.photographId, t.variant] })]);

export const vehicleSocialLinks = automotiveSchema.table("vehicle_social_links", {
  ...vehicleReference(), id: uuid("id").notNull().defaultRandom(),
  contentType: text("content_type", { enum: ["post", "reel"] }).notNull(), url: text("url").notNull(),
  title: text("title"), displayOrder: integer("display_order").notNull(),
  createdAt: instant("created_at").notNull().defaultNow(), updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.vehicleId, t.id] })]);

export const commercialSettings = automotiveSchema.table("commercial_settings", {
  organizationId: uuid("organization_id").primaryKey(), commercialName: text("commercial_name").notNull(),
  whatsappNumber: text("whatsapp_number").notNull(), telephone: text("telephone"), email: text("email"), address: text("address"),
  businessHours: text("business_hours").notNull(), instagramProfile: text("instagram_profile"), whatsappTemplate: text("whatsapp_template"),
  interestEnabled: boolean("interest_enabled").notNull().default(false), revision: integer("revision").notNull().default(1),
  updatedAt: instant("updated_at").notNull().defaultNow(), updatedBy: uuid("updated_by").notNull(),
});

export const automotiveLeads = automotiveSchema.table("automotive_leads", {
  organizationId: organization(), id: uuid("id").notNull().defaultRandom(), vehicleId: uuid("vehicle_id"), vehicleSnapshot: jsonb("vehicle_snapshot"),
  name: text("name").notNull(), phone: text("phone").notNull(), email: text("email"), message: text("message"),
  status: text("status", { enum: ["new", "in_progress", "completed", "archived"] }).notNull().default("new"),
  internalObservations: text("internal_observations"), submissionKey: uuid("submission_key").notNull(), revision: integer("revision").notNull().default(1),
  createdAt: instant("created_at").notNull().defaultNow(), updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.id] })]);

export const automotiveLeadLimits = automotiveSchema.table("automotive_lead_limits", {
  organizationId: organization(), contactHash: text("contact_hash").notNull(), windowStarted: instant("window_started").notNull(), attempts: integer("attempts").notNull(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.contactHash] })]);

export const automotiveLeadEvents = automotiveSchema.table("automotive_lead_events", {
  organizationId: organization(), leadId: uuid("lead_id").notNull(), id: uuid("id").notNull().defaultRandom(), actorId: uuid("actor_id"),
  event: text("event_type").notNull(), previousState: jsonb("previous_state"), newState: jsonb("new_state").notNull(), createdAt: instant("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.id] })]);

export const automotiveSettingsEvents = automotiveSchema.table("automotive_settings_events", {
  organizationId: organization(), id: uuid("id").notNull().defaultRandom(), actorId: uuid("actor_id").notNull(),
  revision: integer("revision").notNull(), createdAt: instant("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.id] })]);
