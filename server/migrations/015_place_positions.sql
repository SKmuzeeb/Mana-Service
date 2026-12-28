-- "Detect my location" compares positions, so the towns we already serve need one. A position set in Admin is kept.
UPDATE locations l SET latitude = v.lat, longitude = v.lng
FROM (VALUES ('Macherla', 'Andhra Pradesh', 16.4800, 79.4300), ('Manikonda', 'Telangana', 17.4050, 78.3800)) v(name, state, lat, lng)
WHERE l.type IN ('city','town','village') AND l.name = v.name AND l.latitude IS NULL AND l.longitude IS NULL
  AND EXISTS (SELECT 1 FROM locations s WHERE s.id = ANY(l.path) AND s.type = 'state' AND s.name = v.state);
