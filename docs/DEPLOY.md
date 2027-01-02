# Shaan: addresses, deploying and limits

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

    your branch -> dev   ->  tests  ->  Dev websites, then the Dev apps
    dev -> qa            ->  tests  ->  QA websites, then the QA apps
    qa -> main           ->  tests  ->  production's program is sent to Catalyst, then it WAITS for step 4 below, then the production apps

Nothing deploys when a test fails. A pull request into `qa` must come from `dev`, and one into `main` from `qa`.

A release, step by step:

1. Open a pull request from your branch to `dev` and merge it. When the run in GitHub > Actions is green, the Dev websites and apps are new. Try them.
2. Open a pull request from `dev` to `qa` and merge it. Try the QA websites and apps.
3. Open a pull request from `qa` to `main` and merge it. Wait until the **deploy** job in GitHub > Actions is green. The new program is now in Catalyst, but homiwell.techenzo.com still shows the old one.
4. By hand, within 5 hours: Catalyst console > Settings > Environments > Deployments > Create Deployment > Generate Diff > Initiate Deployment > Yes, Proceed. This cannot be done before step 3, because Catalyst would copy the old program.
5. The **apps** job notices by itself that the new version is online, then sends the production apps. Google may check them first.

If step 4 took longer than 5 hours, do it and press **Re-run failed jobs** in GitHub > Actions.

Set up once:

1. Run `catalyst token:generate` to get a token for step 3.
2. Make the GitHub environments `dev`, `qa` and `prod`. Limit `dev` and `qa` to the branch of the same name, and `prod` to the branch `main`.
3. In each, save the token as the secret `CATALYST_TOKEN` and the whole of `deploy/private/<env>.json` as the secret `APP_SETTINGS`.

## Automatic payouts

Off until you connect them. In Cashfree, open a **Payouts** account (it is separate from payments and holds its own balance). Put `CASHFREE_PAYOUT_ID`, `CASHFREE_PAYOUT_SECRET` and `CASHFREE_PAYOUT_KEY` (Payouts > Developers > Two-Factor Authentication > Public Key) into `deploy/private/<env>.json`, run `npm run pipeline:keys`, release, and switch on **Admin > Settings > Send payouts by themselves**.

## Settings

`deploy/private/` holds every setting and password, and git ignores it. **Back that folder up**, together with `android/signing/`: without `ENCRYPTION_KEY`, stored bank and identity numbers cannot be read, and without the signing key, installed apps cannot be updated. A deploy sends the settings to Catalyst, so change them in the file, not in the console.

## Android apps

    npm run apps:upload prod      # builds both apps for that environment and puts them behind the QR codes in Admin > Mobile apps
    npm run apps:store prod       # makes the files for Google Play

Dev's database keeps the apps of Dev and QA (`APPS_IN` in `deploy/settings.ts`), and QA's download links lead there. Production keeps its own.

Download pages: https://homiwell.techenzo.com/app (customers) and https://homiwell.techenzo.com/work/app (providers). dev and QA have the same two pages, `/app` and `/work/app`, on their own addresses.

Commit and push `mobile/` and `shared/` first: the build waits for the "App code" run on GitHub. Keep each app under about 30 MB, because Catalyst sends an empty file above that.

dev, QA and production apps share one app identity, so a phone holds one of them at a time.

An installed app compares its build with the newest upload each time it opens, and shows **Update available**. **Update** downloads the new version inside the app and opens Android's install screen, which ends with **Open**. So `npm run apps:upload prod` is all it takes to offer an update. Copies from Google Play are updated by Google Play.

## Google sign-in

In Google Cloud Console, open the web client in `GOOGLE_CLIENT_ID` and add all four addresses (dev, QA and both for production) under **Authorized JavaScript origins**, without a slash at the end. Until then the Google button shows an error.

In the phone apps, Google's own "Choose an account" window opens inside the app. For that, the same Google project has one **Android** client per app, with the app ID (`com.manaservices.app`, `com.manaservices.provider`; from Google Play `com.homiwell.app`, `com.homiwell.provider`) and the SHA-1 fingerprint of our signing key. If Google Play signs the apps later, add one more Android client per app with the fingerprint that Play Console shows. A phone that cannot open the window uses its browser.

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
| Password codes | Sent by email in production, at most 200 a day (`MAIL_DAILY_LIMIT`). dev and QA show the code on the page and send nothing | The mailbox may have its own daily limit |

A site that is busy all day runs about 720 hours a month: roughly **$14 a month**. Zoho also has a one-time credit for new customers; whether this account can claim it is shown in its billing page.

Photos and the Android apps are kept in the database, so they count towards its size. A photo takes about 0.1 to 0.3 MB.

## Password codes by email

The server signs in to a mailbox and sends the code from there. `MAIL_HOST` (`smtp.gmail.com` if empty), `MAIL_PORT` (465), `MAIL_USER`, `MAIL_PASSWORD` and `MAIL_FROM` go into `deploy/private/prod.json` and the `APP_SETTINGS` secret. The mailbox must be allowed to send as `MAIL_FROM`; people see it as "Shaan". For Gmail, `MAIL_PASSWORD` is an app password.

If a code cannot be sent, the log says why. The page does not say whether an account exists. An account without an email address gets no code: the office can add the address, or give a new password.

## Online payments (Cashfree)

- `FIREBASE_KEY` (the Firebase service-account JSON as base64) lets the server ring a locked phone. It goes into the same two places. `deploy/private/firebase.json` holds the project, API key, sender and the two app ids that `mobile/build-apps.ts` puts into the apps. Without them jobs ring only while the app is open.
- `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY` and `CASHFREE_ENV` go into `deploy/private/<env>.json` and the `APP_SETTINGS` secret. Use `sandbox` keys on dev and QA and `production` keys on prod; the app refuses to start with the wrong kind. Without keys the Pay button is hidden.
- The customer sees **Pay now** once the office confirms the booking and it has a price. The server asks Cashfree for the result before it counts any money.
- Cashfree reports results to `/api/v1/payments/cashfree`. Each order carries this address, so nothing has to be added under Webhooks.
- Live payments work only from websites approved in Cashfree under **Developers > Whitelisting**. The site needs its contact, terms, refund and privacy pages for that; fill in the phone, email and address under **Settings** in the admin console.
- To refund, use **Refund** in the Cashfree dashboard, then record it on the booking in the admin console.
