# Homiwell

*Local Services. Made Easy.* Customer website, provider website, admin console and API for running a home and local services marketplace.

## Run it

Needs Node 24 or newer. A private PostgreSQL is included, so nothing else has to be installed.

```
npm install
npm run setup     # first time only: creates server/.env with random secrets and a Super Admin
npm run dev       # database, API, admin console and both websites together
```

- Customer site: http://localhost:5174
- Provider site: http://localhost:5175
- Admin console: http://localhost:5173
- API: http://localhost:4000/api/v1, documentation at `/api/v1/docs`
- Admin sign-in: `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `server/.env`

| Command | What it does |
| --- | --- |
| `npm run db:demo` | Loads fictional services, providers, customers and bookings |
| `npm run db:reset` | **Deletes everything** and starts again with essential data |
| `npm run db:migrate` / `npm run db:seed` | Applies database changes / adds missing essential data |
| `npm test` | API tests, in a separate database |
| `npm run build` then `npm start` | Production build, with the API serving all three web apps (set `SITE_HOST` and `PROVIDER_HOST`, below) |

Demo staff `manager@manaservices.test` (Service Manager) and `support@manaservices.test` (Support Staff) use the Super Admin's seed password. So does the demo customer, who signs in to the customer site with mobile number `9000000200`, and the demo provider, who signs in to the provider site with `9000000300`. All demo people, phone numbers and bookings are fictional.

## Codes for a forgotten password

Signing up needs no code unless `SMS_PROVIDER` is set. A forgotten password is reset with a 6-digit code that `RESET_CODES` sends: `whatsapp`, or `console` for tests, which shows the code on the page. When both are empty, the sign-in page asks people to call the office. A code lasts 10 minutes, works once and allows 5 tries. One number can get 5 codes an hour, 45 seconds apart, and `SMS_DAILY_LIMIT` caps the total. The limits are in `server/src/lib/phone-codes.ts`.

If staff already added a customer with the same number, the new account takes over that profile and its bookings. The same is true for providers, who also keep their approval.

## Android apps

Two React Native apps in `mobile/`: **Homiwell** for customers and **Homiwell Provider** for providers. They need the Android SDK (`C:\Android\Sdk`, or set `ANDROID_HOME`) and JDK 21, and `npm ci` once inside `mobile/`. GitHub ("App code") prepares their code for release after every push to `main`.

```
npm run apps
```

This builds the websites and both apps, and puts the apps where the API serves them. The QR codes are in the admin portal under **Mobile apps** (http://localhost:5173/apps). A code opens the "Get the app" page, which has the download button.

- Test phones must be on the same Wi-Fi as this computer. They use ports 4001 (customers) and 4002 (providers), which also serve the API.
- If this computer's Wi-Fi address changes, run `npm run apps` again and scan the new code.
- **Back up `android/signing/`.** It holds the signing key and is not in git. Without it, installed apps can never be updated.

To go live, put the websites on public https addresses, set `SITE_URL` and `PROVIDER_URL` in `server/.env`, and run `npm run apps` again. For Google Play, run `npm run apps:store`, upload both bundles from your Play Console account, then paste the store links into **Mobile apps**. The app IDs `com.manaservices.app` and `com.manaservices.provider` cannot change after publishing.

## Structure

- `server/` Express API. `src/modules` holds one file per area, `src/lib/booking.ts` the booking rules shared by admin and mobile, `migrations/` the SQL.
- `site/` customer website. It takes its design system and helpers from `web/src` through the `@` alias.
- `provider/` provider website: jobs, start and finish, profile. It shares sign-in, messages and page setup with the customer site through `web/src/public`.
- `web/` admin console. `src/pages` holds one file per screen, `src/components/ui` the design system.
- `shared/i18n/` interface text. The key is the English source.

Customers and providers each have their own httpOnly session cookie, separate from staff sessions.

A provider sees a customer's phone number, address and notes only while the job is open. Mobile apps use the same API: see the Mobile sections of the API documentation.

## Before launch

- **Set up SMS.** `SMS_PROVIDER=console` is test mode: the code is shown on the page and nothing is sent. The API refuses to start in production with it. For MSG91, create an account, register your sender and OTP template (Indian DLT rules require this), then set `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID`. Another provider is one function in `server/src/lib/sms.ts`. Sending through MSG91 has not been tried with a real account.
- **No payment gateway.** Staff record payments and refunds by hand; no money moves.
- **Locations are a sample.** All states are loaded, with only a few districts. Import the rest from CSV on the Locations page.
- **Telugu and Hindi** cover navigation, actions, statuses and the main labels. Have a fluent speaker review them, and finish the rest under Languages & Translations.
- Set `SITE_HOST` and `PROVIDER_HOST` to the host names of the customer and provider sites. The API serves the admin console on any other host.
- Use a managed PostgreSQL with backups, HTTPS, durable storage for `uploads/`, and new values for every secret in `server/.env.example`.
- Do not load demo data, and replace the seed password after the first sign-in.
