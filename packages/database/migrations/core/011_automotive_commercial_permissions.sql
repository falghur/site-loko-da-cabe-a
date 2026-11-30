INSERT INTO platform.permissions (key) VALUES
  ('automotive.videos.read'), ('automotive.videos.manage'),
  ('automotive.testimonials.read'), ('automotive.testimonials.manage'),
  ('automotive.arrivals.read'), ('automotive.arrivals.manage'),
  ('automotive.visits.read'), ('automotive.visits.manage')
ON CONFLICT DO NOTHING;
