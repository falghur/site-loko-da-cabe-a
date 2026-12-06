ALTER TABLE platform.portal_notifications
  DROP CONSTRAINT IF EXISTS portal_notifications_category_check;

ALTER TABLE platform.portal_notifications
  ADD CONSTRAINT portal_notifications_category_check
  CHECK (category IN (
    'announcement','tuition_upcoming','tuition_overdue','payment_confirmed',
    'graduation_recorded','contract_decision','store_pickup','event_registration'
  ));
