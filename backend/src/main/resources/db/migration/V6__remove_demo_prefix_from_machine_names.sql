-- Display names are shown throughout the dashboard; drop the "Demo " prefix there.
UPDATE equipment
SET display_name = upper(substring(display_name FROM 6 FOR 1)) || substring(display_name FROM 7)
WHERE display_name LIKE 'Demo %';
