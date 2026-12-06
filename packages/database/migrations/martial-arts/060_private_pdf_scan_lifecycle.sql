ALTER TABLE platform.training_material_assets
  ADD COLUMN pdf_scan_state text,
  ADD COLUMN pdf_scan_attempts smallint NOT NULL DEFAULT 0 CHECK (pdf_scan_attempts BETWEEN 0 AND 3),
  ADD COLUMN pdf_scan_started_at timestamptz,
  ADD COLUMN pdf_scan_finished_at timestamptz,
  ADD COLUMN pdf_scan_lease_until timestamptz,
  ADD COLUMN pdf_scan_job_token uuid,
  ADD COLUMN pdf_scan_error_code text;

-- Existing PDFs are retained but quarantined until the new scanner explicitly approves them.
UPDATE platform.training_material_assets SET pdf_scan_state='pending_scan' WHERE asset_type='pdf';

ALTER TABLE platform.training_material_assets
  ADD CONSTRAINT training_material_pdf_scan_state CHECK (
    (asset_type='pdf' AND pdf_scan_state IN ('pending_scan','scanning','approved','rejected','scan_failure')
      AND (pdf_scan_error_code IS NULL OR pdf_scan_error_code IN (
        'malformed_pdf','unsupported_pdf_content','encrypted_pdf','malware_detected',
        'scanner_unavailable','scanner_timeout','signature_database_stale','storage_missing','scan_internal'
      )))
    OR (asset_type<>'pdf' AND pdf_scan_state IS NULL AND pdf_scan_attempts=0
      AND pdf_scan_started_at IS NULL AND pdf_scan_finished_at IS NULL AND pdf_scan_lease_until IS NULL
      AND pdf_scan_job_token IS NULL AND pdf_scan_error_code IS NULL)
  );

CREATE INDEX training_material_pdf_scan_queue
  ON platform.training_material_assets (pdf_scan_state,created_at,organization_id,id)
  WHERE asset_type='pdf' AND removed_at IS NULL;
