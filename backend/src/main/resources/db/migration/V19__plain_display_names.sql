-- Shorter display names for the seeded accounts (only if nobody has renamed them).
UPDATE app_users SET display_name = 'Nurse' WHERE username = 'nurse' AND display_name = 'Demo nurse';
UPDATE app_users SET display_name = 'Technician' WHERE username = 'technician' AND display_name = 'Demo technician';
UPDATE app_users SET display_name = 'Administrator' WHERE username = 'admin' AND display_name = 'Demo administrator';
UPDATE app_users SET display_name = 'Ward display' WHERE username = 'display' AND display_name = 'Ward display (demo)';
