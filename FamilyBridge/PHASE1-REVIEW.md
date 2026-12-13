# FamilyBridge 1.1.0 local review

Open the review HTML in a browser or install the separate Android review build. Use fictional information only. Choose Try a sample family. Open Circles to switch between Mom and Dad, and All circles calendar for a private seven-day combined schedule. Both samples use the same four fictional members.

Choose Evening check-in as Sarah. Open Task discussion, add a comment and request a handoff to Daniel. Switch to Daniel in Family, then open the request and accept. Check Activity. The assigned member remains responsible until acceptance. Recurring handoffs affect one date.

The Home advertisement promotes EveryDay without tracking. The review shows the free experience. The connected app checks the paying organizer's own membership. Invitations to a paid circle do not remove ads. Dismiss hides the card for this session.

Reminders use local time and require notification permission. The web page must remain open. Android uses inexact alarms for up to 100 distinct reminder times in the next seven days. Reopen after reboot or a time-zone change. Changes made elsewhere can leave alerts stale until the device refreshes. There is no remote push service. The newest 150 activity entries are retained per circle.

## Release preparation

No production changes are included in this review. Run npm ci, npm test and npm run build. Build Android with -PofflineReview :app:assembleDebug for offline testing. Omit -PofflineReview for the connected build. Use a staging database with migrations through 202612130005. Deploy the edge code with the existing sandbox exclusion configured before enabling multi-circle access. Test concurrent edits, stale clients, payment isolation, notifications and sign-in on a real device before release. Legacy clients cannot save changes for multi-circle users without an explicit circle identifier.
