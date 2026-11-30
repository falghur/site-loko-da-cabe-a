ALTER TABLE platform.charges
 DROP CONSTRAINT charges_kind_check,
 ADD CONSTRAINT charges_kind_check CHECK (kind IN ('recurring', 'enrollment', 'exam', 'other', 'store'));
