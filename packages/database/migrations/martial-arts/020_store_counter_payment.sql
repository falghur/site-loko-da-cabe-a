ALTER TABLE platform.store_sales ADD COLUMN point_of_sale_method text
 CHECK (point_of_sale_method IN ('cash', 'pix', 'debit_card', 'credit_card', 'bank_transfer', 'other'));
ALTER TABLE platform.store_sales ADD CONSTRAINT store_sales_payment_source
 CHECK (point_of_sale_method IS NULL OR charge_id IS NULL);
