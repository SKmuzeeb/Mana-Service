-- Service Managers look after customers too: see them, add them and invite them by email.
INSERT INTO role_permissions SELECT r.id, p.key FROM roles r, permissions p WHERE r.key = 'service_manager' AND p.key IN ('customers.view', 'customers.manage') ON CONFLICT DO NOTHING;
