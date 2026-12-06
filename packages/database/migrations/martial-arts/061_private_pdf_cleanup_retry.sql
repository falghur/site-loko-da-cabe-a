ALTER TABLE platform.training_material_assets
  ADD COLUMN pdf_cleanup_pending boolean NOT NULL DEFAULT false,
  ADD COLUMN pdf_cleanup_lease_until timestamptz,
  ADD COLUMN pdf_cleanup_job_token uuid;

-- Previously removed PDFs may have been left on disk after a transient delete failure.
UPDATE platform.training_material_assets
SET pdf_cleanup_pending=true
WHERE asset_type='pdf' AND removed_at IS NOT NULL;

ALTER TABLE platform.training_material_assets
  ADD CONSTRAINT training_material_pdf_cleanup_state CHECK (
    (asset_type='pdf' AND (pdf_cleanup_pending OR
      (pdf_cleanup_lease_until IS NULL AND pdf_cleanup_job_token IS NULL)))
    OR (asset_type<>'pdf' AND NOT pdf_cleanup_pending
      AND pdf_cleanup_lease_until IS NULL AND pdf_cleanup_job_token IS NULL)
  );

CREATE INDEX training_material_pdf_cleanup_queue
  ON platform.training_material_assets (pdf_cleanup_pending,pdf_cleanup_lease_until,created_at,organization_id,id)
  WHERE asset_type='pdf' AND removed_at IS NOT NULL;
