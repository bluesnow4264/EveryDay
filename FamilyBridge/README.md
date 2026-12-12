# EveryDay / FamilyBridge

Run this directory as a separate Node 22+ service on its own HTTPS origin. The app uses the existing EveryDay Supabase project jsnkreisuvrieigfprnm. The only shared application resource is Auth. Use separate origins, storage keys, database roles and private schemas for future apps. Never let another app use these DB credentials. Project admins and the database owner remain trusted across apps. Shared Auth provides one account, with a separate sign-in on each origin.

## Verify locally

Run npm ci and npm test from this directory. Tests use an in-memory Postgres database with mock identities and a simulated browser document. They do not send email or touch the live project.

## First deployment

1. Check the project reference. Review and apply supabase/migrations/202612120001_familybridge.sql once in the EveryDay SQL editor as postgres. Keep familybridge outside exposed Data API schemas. The script creates a restricted login with no password. Set a random password privately with psql's \password familybridge_server command as an administrator. Store it only in the service secret manager.
2. In Supabase Auth, enable email magic links. Add the exact app URL including trailing slash to allowed redirects. Leave the shared Site URL and other apps' entries intact. Configure production email delivery and confirm template redirects honor the requested redirect. The public project URL and publishable key are in shared/auth/everyday.mjs. Never substitute a secret or service key.
3. From the dashboard Connect panel use the session pooler host as PGHOST, PGPORT=5432, PGUSER=familybridge_server.jsnkreisuvrieigfprnm and the role password as PGPASSWORD. For direct IPv6 use the direct hostname and PGUSER=familybridge_server. The database is postgres. TLS certificate verification is mandatory. If needed mount the project CA certificate and set PG_CA_FILE to its path. Keep all DB settings server-side.
4. Build with npm ci --omit=dev and run npm start. Or build the Dockerfile and inject the same variables at runtime. Default bind is 127.0.0.1 on port 3000. Set HOST=0.0.0.0 for container hosting and PORT as assigned. Terminate HTTPS at your host, limit API requests and body sizes, and avoid logging authorization headers, callback query strings and body content. GET / serves the sign-in page. A static-only host cannot run this backend.
5. Smoke test with fictional data before launch. Open a magic link in the same browser profile that requested it. Create a circle, invite a second account in a separate profile, and verify a recurring task syncs after refresh. Verify a third account has no access, try a reused invitation and sign out. No live migration or email tests were performed during packaging.

## Scope

One circle per account. The organizer sends a single-use, 24-hour invitation that grants full circle access to its first authenticated redeemer. Members can edit all tasks. Only authors edit or delete their updates. Active tabs poll every 15 seconds and conflicting revisions require a retry. Schedules use local calendar dates and wall clock times. Sample data stays in the browser. No automatic import of prototype data.

This is an initial deployment candidate. Each circle has a 900 KB save limit. Before handling sensitive care data, implement member revocation, ownership transfer, deletion and retention workflows, expired invite cleanup and review privacy and backup requirements. Deleting an Auth user removes membership but does not delete their historical contributions or reassign ownership. Do not delete a shared account to remove access to just one app.
