INSERT INTO platform.permissions(key) VALUES
 ('automotive.deals.manage'),('automotive.offers.manage'),('automotive.trade.manage'),
 ('automotive.costs.manage'),('automotive.editorial.manage'),('automotive.sales.manage')
 ON CONFLICT DO NOTHING;
