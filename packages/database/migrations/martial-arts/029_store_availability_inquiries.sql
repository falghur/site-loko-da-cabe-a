ALTER TABLE platform.store_orders
  ADD COLUMN availability_inquiry boolean NOT NULL DEFAULT false;
