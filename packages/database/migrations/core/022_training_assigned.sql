-- Explicit delegation, never granted to a role implicitly.
INSERT INTO platform.permissions(key) VALUES ('martial_arts.training.assigned.manage') ON CONFLICT DO NOTHING;
