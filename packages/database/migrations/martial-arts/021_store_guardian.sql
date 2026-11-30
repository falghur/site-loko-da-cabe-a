ALTER TABLE platform.store_sales ADD COLUMN guardian_id uuid;
ALTER TABLE platform.store_sales ADD CONSTRAINT store_sale_guardian
 FOREIGN KEY (organization_id, guardian_id) REFERENCES platform.guardians (organization_id, id);
ALTER TABLE platform.store_sales ADD CONSTRAINT store_sale_guardian_student
 CHECK (guardian_id IS NULL OR student_id IS NOT NULL);
