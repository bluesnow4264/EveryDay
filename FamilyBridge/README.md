## FamilyBridge Plus on Supabase

The hosted function reads FAMILYBRIDGE_STRIPE_LIVE_KEY from server secrets. A missing or test key disables checkout. Keep sandbox customer mappings separate from production. If migrating the original test installation, exclude the QA user with FAMILYBRIDGE_SANDBOX_USER_ID before switching to live billing. The local Node service uses the sandbox. Never connect a sandbox service to the live database.

Live checkout validates product, price, currency, amount and interval. Enable Stripe customer portal cancellation. The backend uses Customers, Checkout Sessions, Billing Portal Sessions, Prices and Subscriptions. Never send a server key to the frontend.

## Local FamilyBridge Plus sandbox

Set FAMILYBRIDGE_STRIPE_TEST_KEY only in the backend secret store for the EveryDay sandbox. Allow customer creation, checkout session creation and listing, and subscription reads. Checkout returns to the FamilyBridge workers.dev origin in billing.mjs. Use fictional data. An active approved monthly or yearly subscription linked by authenticated user ID allows circle creation. Joining by invitation remains free. An eligible account can explicitly start one 14-day trial when creating its circle. The database controls the deadline. No card or automatic billing is involved. The organizer sees in-app reminders at three days and one day left. After expiry, members can read and finish tasks, and organizers can revoke access. Planning resumes with verified Plus. Stripe status for trial circles is cached for up to five minutes and refreshed on organizer reload. New direct purchases use the same renewal check without a free period. Pre-existing circles retain their existing behavior.

## Update for an existing installation

The initial EveryDay schema already exists on the original project. Do not repeat the initial migration. For a new database, apply all migrations in filename order. For an upgrade, apply 202612130001_familybridge_access.sql then 202612130002_familybridge_plus.sql and 202612130003_familybridge_trial.sql, update the Edge Function or Node backend, then publish the web assets. Use a staging project before a production rollout.

Organizers can remove another member or cancel unused invitations in Family. Removal invalidates outstanding invitations and reopens unfinished assignments. Past posts and completed tasks keep the original member name. An already open screen can retain its last view until refresh. Revocation does not erase previously viewed information. Test with fictional data.

The Tasks tab supports person, title and notes search and rolling date filters. The list includes upcoming repeats over seven days, explicit exceptions and the latest outstanding past occurrence per series. Calendar expands repeats for the displayed week. The overdue count is not a complete ledger of every missed repetition.

Email reset links use the same allowed return URL as login. Verify actual delivery and password changes on a test account. Tests use simulated browser state, synthetic identities, and a local PostgreSQL engine. The Android preview and single-file HTML run offline with no account access.
# EveryDay / FamilyBridge

Run this directory as a separate Node 22+ service on its own HTTPS origin. The app uses the existing EveryDay Supabase project jsnkreisuvrieigfprnm. The only shared application resource is Auth. Use separate origins, storage keys, database roles and private schemas for future apps. Never let another app use these DB credentials. Project admins and the database owner remain trusted across apps. Shared Auth provides one account, with a separate sign-in on each origin.

## Verify locally

Run npm ci and npm test from this directory. Tests use an in-memory Postgres database with mock identities and a simulated browser document. They do not send email or touch the live project.

## Supabase Edge Function

Deploy the `familybridge` function to the existing EveryDay project. It handles JSON requests and uses the same circle logic as the Node service. It verifies the bearer token with Supabase Auth before opening a database transaction.

Set `FAMILYBRIDGE_DATABASE_URL` in the project's Edge Function secrets using the existing `familybridge_server` login. For the Supabase transaction pooler, use the project-qualified username and port 6543 from the Connect panel. Use `sslmode=verify-full` and keep the role password in the secret manager. The Android preview uses local sample data.

Run the browser frontend with `FAMILYBRIDGE_USE_EDGE=true` to route requests to the deployed function. The frontend only needs the publishable key in this mode. Add its exact HTTPS URL to Supabase Auth's allowed redirects for magic links.

The browser sign-in page supports email and password, email sign-in links, and Google. Registration uses the shared EveryDay Auth tenant and sends an email confirmation when enabled. Enable the Google provider in that tenant with a Google OAuth web client and add the Supabase callback URL shown in the provider settings to the Google client. Use the same allowed FamilyBridge redirect for Google and email confirmation.

## Static frontend deployment

Run `npm ci`, `npm test`, and `npm run build`. The `dist/` folder contains the static web app with the EveryDay publishable key and the Supabase Edge Function URL. Publish it through the included Wrangler configuration with `wrangler deploy` in the LianPath Cloudflare account. The initial deployment is at `https://familybridge.bluesnow4264.workers.dev/`. Add that exact URL (including the trailing slash) to the EveryDay Auth redirect allow list when deploying to a new origin. For external email registrations use a configured Supabase SMTP sender.

To test invitations with two verified accounts, generate a link from the organizer’s Family tab. Open it in the invitee’s browser, sign in, choose **Review invitation**, and submit **Accept invitation**. Refresh both accounts and confirm a shared task syncs. A link expires after 24 hours and can only be accepted once.

## First deployment

1. Check the project reference. Review and apply supabase/migrations/202612120001_familybridge.sql once in the EveryDay SQL editor as postgres. Keep familybridge outside exposed Data API schemas. The script creates a restricted login with no password. Set a random password privately with psql's \password familybridge_server command as an administrator. Store it only in the service secret manager.
2. In Supabase Auth, enable email magic links. Add the exact app URL including trailing slash to allowed redirects. Leave the shared Site URL and other apps' entries intact. Configure production email delivery and confirm template redirects honor the requested redirect. The public project URL and publishable key are in shared/auth/everyday.mjs. Never substitute a secret or service key.
3. From the dashboard Connect panel use the session pooler host as PGHOST, PGPORT=5432, PGUSER=familybridge_server.jsnkreisuvrieigfprnm and the role password as PGPASSWORD. For direct IPv6 use the direct hostname and PGUSER=familybridge_server. The database is postgres. TLS certificate verification is mandatory. If needed mount the project CA certificate and set PG_CA_FILE to its path. Keep all DB settings server-side.
4. Build with npm ci --omit=dev and run npm start. Or build the Dockerfile and inject the same variables at runtime. Default bind is 127.0.0.1 on port 3000. Set HOST=0.0.0.0 for container hosting and PORT as assigned. Terminate HTTPS at your host, limit API requests and body sizes, and avoid logging authorization headers, callback query strings and body content. GET / serves the sign-in page. A static-only host cannot run this backend.
5. Smoke test with fictional data before launch. Open a magic link in the same browser profile that requested it. Create a circle, invite a second account in a separate profile, and verify a recurring task syncs after refresh. Verify a third account has no access, try a reused invitation and sign out. No live migration or email tests were performed during packaging.

## Scope

One circle per account. The organizer sends a single-use, 24-hour invitation that grants full circle access to its first authenticated redeemer. Members can edit all tasks. Only authors edit or delete their updates. Visible tabs poll every 15 seconds during activity and every 60 seconds after one minute without interaction. Hidden tabs pause polling. Checks send the current circle revision so the server can skip returning unchanged data. Conflicting edits require a retry. Schedules use local calendar dates and wall clock times. Sample data stays in the browser. No automatic import of prototype data.

This is an initial deployment candidate. Each circle has a 900 KB save limit. Before handling sensitive care data, implement ownership transfer, deletion and retention workflows, expired invite cleanup and review privacy and backup requirements. Deleting an Auth user removes membership but does not delete their historical contributions or reassign ownership. Do not delete a shared account to remove access to just one app.

