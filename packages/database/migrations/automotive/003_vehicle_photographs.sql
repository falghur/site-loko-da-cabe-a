-- The existing verified-cover row remains the authoritative cover target.
-- Photographs reference it so a vehicle cannot point at another vehicle's media.
CREATE TABLE platform.vehicle_photographs (
  organization_id uuid NOT NULL,
  vehicle_id uuid NOT NULL,
  id uuid NOT NULL,
  display_order integer NOT NULL CHECK (display_order >= 0),
  uploaded_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, vehicle_id, id),
  CONSTRAINT photograph_order UNIQUE (organization_id, vehicle_id, display_order)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (organization_id, vehicle_id, id)
    REFERENCES platform.vehicle_verified_covers (organization_id, vehicle_id, id)
);

CREATE TABLE platform.vehicle_photo_variants (
  organization_id uuid NOT NULL,
  vehicle_id uuid NOT NULL,
  photograph_id uuid NOT NULL,
  variant text NOT NULL CHECK (variant IN ('main', 'medium', 'thumb')),
  storage_key text NOT NULL UNIQUE
    CHECK (storage_key ~ '^[a-f0-9]{32}-(main|medium|thumb)\.webp$'),
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  byte_size integer NOT NULL CHECK (byte_size > 0),
  PRIMARY KEY (organization_id, vehicle_id, photograph_id, variant),
  FOREIGN KEY (organization_id, vehicle_id, photograph_id)
    REFERENCES platform.vehicle_photographs (organization_id, vehicle_id, id)
);

CREATE INDEX vehicle_photograph_order
  ON platform.vehicle_photographs (organization_id, vehicle_id, display_order);
