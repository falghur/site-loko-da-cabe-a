CREATE INDEX store_orders_contact_window
 ON platform.store_orders (organization_id, phone, created_at DESC);
