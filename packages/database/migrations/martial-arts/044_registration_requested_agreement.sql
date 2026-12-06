-- Solicitações públicas guardam apenas uma proposta para revisão administrativa.
-- A criação do contrato continua sendo uma operação separada e autorizada.
ALTER TABLE platform.student_registration_requests
  ADD COLUMN requested_agreement jsonb;

ALTER TABLE platform.student_registration_requests
  ADD CONSTRAINT student_registration_requested_agreement_object
  CHECK (requested_agreement IS NULL OR jsonb_typeof(requested_agreement) = 'object');
