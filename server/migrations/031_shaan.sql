-- The company's name in front of customers is now Shaan. A name that the office typed itself is left alone.
UPDATE settings SET value = '"Shaan"' WHERE key = 'businessName' AND value = '"Homiwell"';
UPDATE users SET full_name = 'Shaan Admin' WHERE full_name = 'Homiwell Admin' AND user_type = 'admin';
UPDATE stalls SET name = replace(name, 'Homiwell', 'Shaan') WHERE name LIKE 'Homiwell %';
-- Phrases keep what the office changed in them.
UPDATE ui_translations SET key = replace(key, 'Homiwell', 'Shaan'), value = replace(replace(replace(value, 'Homiwell', 'Shaan'), 'హోమీవెల్', 'షాన్'), 'होमीवेल', 'शान') WHERE key LIKE '%Homiwell%';
