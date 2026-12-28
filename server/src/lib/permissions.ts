/** The full permission catalogue. Seeded into `permissions`; roles are mapped to these in the database. */
export const PERMISSIONS = [
  ['services.view', 'Services', 'View services'],
  ['services.manage', 'Services', 'Create and edit services'],
  ['services.publish', 'Services', 'Publish, unpublish and archive services'],
  ['services.delete', 'Services', 'Delete services'],
  ['categories.view', 'Categories', 'View categories'],
  ['categories.manage', 'Categories', 'Create, edit and delete categories'],
  ['providers.view', 'Providers', 'View providers'],
  ['providers.manage', 'Providers', 'Create and edit providers and assign services'],
  ['providers.approve', 'Providers', 'Approve, reject and suspend providers'],
  ['providers.sensitive', 'Providers', 'Reveal bank and identity details'],
  ['customers.view', 'Customers', 'View customers'],
  ['customers.manage', 'Customers', 'Edit customers'],
  ['bookings.view', 'Bookings', 'View bookings'],
  ['bookings.manage', 'Bookings', 'Create, assign and update bookings'],
  ['payments.manage', 'Bookings', 'Record payments and refunds'],
  ['wallet.view', 'Wallet', 'View provider wallets and withdrawals'],
  ['wallet.manage', 'Wallet', 'Pay or refuse withdrawals and correct wallets'],
  ['problems.view', 'Settings', 'Get alerts when the apps or websites break'],
  ['locations.view', 'Locations', 'View locations'],
  ['locations.manage', 'Locations', 'Add, import and enable locations'],
  ['reviews.view', 'Reviews', 'View reviews'],
  ['reviews.moderate', 'Reviews', 'Moderate and respond to reviews'],
  ['tickets.view', 'Tickets', 'View tickets'],
  ['tickets.manage', 'Tickets', 'Answer and resolve tickets'],
  ['promotions.view', 'Promotions', 'View promotions'],
  ['promotions.manage', 'Promotions', 'Create and edit promotions'],
  ['translations.view', 'Translations', 'View translations'],
  ['translations.manage', 'Translations', 'Edit translations and languages'],
  ['reports.view', 'Reports', 'View and export reports'],
  ['reports.financial', 'Reports', 'View revenue figures'],
  ['settings.manage', 'Settings', 'Change business settings'],
  ['team.manage', 'Settings', 'Invite and manage team members'],
  ['roles.manage', 'Settings', 'Change what each role can do'],
  ['audit.view', 'Settings', 'View the audit log'],
] as const;
export type Permission = (typeof PERMISSIONS)[number][0];

const all = PERMISSIONS.map((p) => p[0]);
const start = (...prefixes: string[]) => all.filter((p) => prefixes.some((x) => p.startsWith(x)));
export const ROLES: { key: string; name: string; description: string; permissions: string[] }[] = [
  { key: 'super_admin', name: 'Super Admin', description: 'Full access, including roles and security.', permissions: all },
  { key: 'admin', name: 'Admin', description: 'Runs day-to-day operations and the team.', permissions: all.filter((p) => p !== 'roles.manage' && p !== 'providers.sensitive') },
  { key: 'service_manager', name: 'Service Manager', description: 'Manages the catalogue, providers and coverage. No financial or security access.',
    permissions: [...start('services.', 'categories.', 'locations.', 'translations.', 'reviews.', 'tickets.', 'promotions.'), 'providers.view', 'providers.manage', 'bookings.view', 'reports.view'] },
  { key: 'support_staff', name: 'Support Staff', description: 'Helps customers and handles bookings.',
    permissions: ['services.view', 'categories.view', 'providers.view', 'locations.view', 'customers.view', 'customers.manage', 'bookings.view', 'bookings.manage', 'reviews.view', 'reviews.moderate', 'tickets.view', 'tickets.manage'] },
];
