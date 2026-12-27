# Homiwell: addresses, deploying and limits

Checked on 27 December 2026.

## Addresses

| | Customers | Providers | Admin |
|---|---|---|---|
| **dev** | https://seva-dev-50049500788.development.catalystappsail.in | [/work](https://seva-dev-50049500788.development.catalystappsail.in/work) | [/admin](https://seva-dev-50049500788.development.catalystappsail.in/admin) |
| **QA** | https://seva-qa-50049500788.development.catalystappsail.in | [/work](https://seva-qa-50049500788.development.catalystappsail.in/work) | [/admin](https://seva-qa-50049500788.development.catalystappsail.in/admin) |
| **production** | https://seva-50049500788.development.catalystappsail.in | [/work](https://seva-50049500788.development.catalystappsail.in/work) | [/admin](https://seva-50049500788.development.catalystappsail.in/admin) |

All three run in the Zoho Catalyst project **Connect**, each as its own AppSail service: `seva-dev`, `seva-qa` and `seva`. Production also has our own address, **https://homiwell.techenzo.com** (with `/work` and `/admin`), which is the one to give to people. Both use the same production database and accounts. The difference is how they are updated:

- The address with `development` is updated by every production release.
- homiwell.techenzo.com is a copy in Catalyst Production and changes only when you promote it: Catalyst console > Settings > Environments > Deployments > Create Deployment > Generate Diff > Initiate Deployment. Do this after each production release, so it does not fall behind the database.

Promoting copies the app, but not its variables or a changed start command. The settings are packed inside the app for that reason. The start command must be `node start.mjs` (AppSail > seva > Configuration, on the Production side). Promoting also copies `seva-dev` and `seva-qa`; those copies are not used and are not set up to run.

The product admin signs in with the email `SEED_ADMIN_EMAIL` and password `SEED_ADMIN_PASSWORD` from `deploy/private/<env>.json` on the owner's PC. The password differs in each environment. It only creates the account: change it later under Account.

dev and QA hold sample data. Production has the starting catalogue from `server/data/catalogue.ts`, added with `npm run catalogue prod`. Running it again adds only what is missing. Review the prices and add the places you serve in the admin portal: nobody can book a home visit until at least one place exists.

## Deploy from your PC

Once: `npm install -g zcatalyst-cli`, then `catalyst login`.

    npm run deploy:dev
    npm run deploy:qa
    npm run deploy:prod

Each updates the database, builds and sends the program, waits until it answers and prints the addresses.

## Deploy through GitHub

    push to dev          ->  tests  ->  dev
    merge dev into qa    ->  tests  ->  QA
    merge qa into prod   ->  tests  ->  production

Nothing deploys when a test fails. A pull request into `qa` must come from `dev`, and one into `prod` from `qa`.

Set up once:

1. Run `catalyst token:generate` to get a token for step 3.
2. Make the GitHub environments `dev`, `qa` and `prod`. Limit each to the branch of the same name.
3. In each, save the token as the secret `CATALYST_TOKEN` and the whole of `deploy/private/<env>.json` as the secret `APP_SETTINGS`.

## Settings

`deploy/private/` holds every setting and password, and git ignores it. **Back that folder up**, together with `android/signing/`: without `ENCRYPTION_KEY`, stored bank and identity numbers cannot be read, and without the signing key, installed apps cannot be updated. A deploy sends the settings to Catalyst, so change them in the file, not in the console.

## Android apps

    npm run apps:upload prod      # builds both apps for that environment and puts them behind the QR codes in Admin > Mobile apps
    npm run apps:store prod       # makes the files for Google Play

Download pages: https://homiwell.techenzo.com/app (customers) and https://homiwell.techenzo.com/work/app (providers). dev and QA have the same two pages, `/app` and `/work/app`, on their own addresses.

Commit and push `mobile/` and `shared/` first: the build waits for the "App code" run on GitHub. Keep each app under about 30 MB, because Catalyst sends an empty file above that.

dev, QA and production apps share one app identity, so a phone holds one of them at a time.

An installed app compares its build with the newest upload each time it opens, and shows **Update available**. **Update** downloads the new version inside the app and opens Android's install screen, which ends with **Open**. So `npm run apps:upload prod` is all it takes to offer an update. Copies from Google Play are updated by Google Play.

## Google sign-in

In Google Cloud Console, open the web client in `GOOGLE_CLIENT_ID` and add all four addresses (dev, QA and both for production) under **Authorized JavaScript origins**, without a slash at the end. Until then the Google button shows an error.

In the phone apps, Google's own "Choose an account" window opens inside the app. For that, the same Google project has one **Android** client per app, with the app ID (`com.manaservices.app`, `com.manaservices.provider`) and the SHA-1 fingerprint of our signing key. If Google Play signs the apps later, add one more Android client per app with the fingerprint that Play Console shows. A phone that cannot open the window uses its browser.

## Watching for errors

Catalyst console > Connect > AppSail > the service > Logs. `"level":50` or more is an error.

## Limits of the free services

| Service | Free | What happens after |
|---|---|---|
| Catalyst AppSail | 900 GB-minutes a month, **for the whole Zoho account, HITA included**. This app uses 256 MB, so that is about **60 running hours a month across everything** | About $0.02 per running hour, and at least **$5 a month for each project** that goes over |
| Catalyst AppSail | The app sleeps after about 5 minutes without visitors, which saves hours. 5 services in a project, 5 copies of each, 100 visits at the same moment per copy, 30 seconds per request | Some can be raised by asking Zoho |
| Aiven PostgreSQL | 1 GB disk, 20 connections, no end date | No automatic charge. The app refuses new records at 150 MB in dev and QA and 700 MB in production, and logs a warning at 80% |
| Aiven PostgreSQL | May be switched off when unused | `keep-awake.yml` visits production once a day. It runs only after the code is on GitHub's main branch |
| GitHub Actions | Free for public repositories | |
| Google sign-in | Free for name and email only | |
| Password codes | **None sent in production until WhatsApp is set up** (below); people call the office. dev and QA show the code on the page and send nothing | Meta charges for each delivered WhatsApp code. For SMS instead, set `SMS_PROVIDER=msg91` with its key and template once there is a paid MSG91 account with DLT registration. `SMS_DAILY_LIMIT` caps it at 500 a day |

A site that is busy all day runs about 720 hours a month: roughly **$14 a month**. Zoho also has a one-time credit for new customers; whether this account can claim it is shown in its billing page.

Photos and the Android apps are kept in the database, so they count towards its size. A photo takes about 0.1 to 0.3 MB.

## Password codes on WhatsApp

Codes go straight through Meta's WhatsApp Cloud API. The owner of the business does steps 1 to 5 once:

1. At https://developers.facebook.com/apps create an app with the use case "Connect with customers through WhatsApp".
2. Add a phone number that is not on WhatsApp, and register it.
3. Add a way to pay in the Billing Hub, with INR as the currency. Meta stops messages from accounts in India in other currencies from 1 January 2027.
4. In WhatsApp Manager create a template: category **Authentication**, type **Copy code**, name `password_code`, language English. Wait until it is approved.
5. In Business Settings > System users, make a token for the app with `whatsapp_business_messaging`. Choose no expiry if Meta offers it: when a token expires, codes stop.

Then put `RESET_CODES` (`whatsapp`), `WHATSAPP_PHONE_ID` (the *Phone number ID*, not the number itself) and `WHATSAPP_TOKEN` into `deploy/private/prod.json` and the `APP_SETTINGS` secret, and release. `WHATSAPP_LANGUAGE` is `en`; if the template was made in English (US), use `en_US`. If a code cannot be sent, the log says why ("WhatsApp answered ..."); the page never does, because that would show who has an account. `SMS_DAILY_LIMIT` caps codes of both kinds.

## Online payments (Cashfree)

- `FIREBASE_KEY` (the Firebase service-account JSON as base64) lets the server ring a locked phone. It goes into the same two places. `deploy/private/firebase.json` holds the project, API key, sender and the two app ids that `mobile/build-apps.ts` puts into the apps. Without them jobs ring only while the app is open.
- `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY` and `CASHFREE_ENV` go into `deploy/private/<env>.json` and the `APP_SETTINGS` secret. Use `sandbox` keys on dev and QA and `production` keys on prod; the app refuses to start with the wrong kind. Without keys the Pay button is hidden.
- The customer sees **Pay now** once the office confirms the booking and it has a price. The server asks Cashfree for the result before it counts any money.
- Cashfree reports results to `/api/v1/payments/cashfree`. Each order carries this address, so nothing has to be added under Webhooks.
- Live payments work only from websites approved in Cashfree under **Developers > Whitelisting**. The site needs its contact, terms, refund and privacy pages for that; fill in the phone, email and address under **Settings** in the admin console.
- To refund, use **Refund** in the Cashfree dashboard, then record it on the booking in the admin console.
