-- Rule names are shown in the dashboard's alert lists; drop the "Demo " prefix there.
-- The thresholds themselves are unchanged and remain simulation values, not approved alarm limits.
UPDATE incident_rules
SET name = upper(substring(name FROM 6 FOR 1)) || substring(name FROM 7)
WHERE name LIKE 'Demo %';
