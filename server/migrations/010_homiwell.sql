-- The company is now called Homiwell. A name that the office typed itself is left alone.
UPDATE settings SET value = '"Homiwell"' WHERE key = 'businessName' AND value = '"Seva Connect"';
UPDATE users SET full_name = 'Homiwell Admin' WHERE full_name = 'Seva Admin' AND user_type = 'admin';
