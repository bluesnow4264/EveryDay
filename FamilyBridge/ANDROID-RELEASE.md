# FamilyBridge Android review

This is an internal review build. It uses the existing EveryDay Supabase project. Use fictional content only. The separate offline sample remains available. Android 1.0.1 supports email/password, invitation paste and Google OAuth via the system browser with PKCE. Allow app.everyday.familybridge://auth/callback in EveryDay Auth. Test warm and cold returns with an invited user. Magic links and password recovery remain web-only. Do not distribute this build as a production app.

## Setup

1. Confirm ownership of package app.everyday.familybridge before uploading. Create a Play subscription familybridge_plus with two auto-renewing base plans monthly and yearly. Suggested US prices are USD 4.99 and 49.99. Do not add another free trial in Play. The existing application trial starts at circle creation.
2. In an isolated staging project apply migrations through 202612130004_familybridge_play.sql. Set up a Google Play Android Publisher service account limited to this app, enable the Google Play Developer API and store its JSON only as FAMILYBRIDGE_PLAY_SERVICE_ACCOUNT in backend secrets. Preserve the production sandbox exclusion FAMILYBRIDGE_SANDBOX_USER_ID when configuring staging or production. Never point local sandbox billing at live customer records.
3. The Edge Function must include play.mjs alongside billing.mjs, api.mjs, circle.js and shared/auth/everyday.mjs. The new feature requires coordinated server, Android and web releases. The Node server remains Stripe-only. Review the fixed Supabase origin, Android CSP and site URLs before switching projects.
4. Run npm ci, npm test and npm run build. Use JDK 17, Android SDK 36, Build Tools 35.0.0, Gradle 8.11.1 and gradle -p android :app:assembleDebug. Configure a private upload key and Play App Signing outside source control before generating a signed release bundle. Never release a debug APK.
5. Test with Play license testers through a testing track. Check localized renewal terms, declines, pending transactions, lost connectivity, reinstall and restore, cancellation, grace period, revocation and a Google account change. Confirm a purchase on Android grants web and invited-member access and vice versa. Exercise cancellation through the original store. Test Play account mismatch, stale and simultaneous checkouts.

## Remaining engineering risks

The app verifies subscription details against Google before client acknowledgement. It retries unfinished confirmations on sign-in or resume and supports manual restoration. Add a durable backend acknowledgement retry and Google real-time developer notifications before release. Refresh currently depends on user activity with a five-minute cache. Pending purchases beyond the 30-minute web checkout hold and purchases made outside the app can overlap. Add reconciliation, token replacement handling and a customer support workflow. A purchase token is sensitive. Keep it private and out of logs. Verify Play Console permissions using a license tester before enabling sales.

## Legal and store review

Review PRIVACY-REVIEW.md, verify the operator and contact information, publish the policies, test the manual account deletion workflow, verify Google Play Data safety and Health apps declarations and run a privacy/security review. No Play listing or production release is included.
