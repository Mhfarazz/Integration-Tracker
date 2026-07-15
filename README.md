# Integration Tracker

A purple/white POS integration tracker with real-time sync, built with React + Vite +
Firebase. This version has **no login screen** — anyone with the link can open and use
it directly.

## A quick security note

Because there's no sign-in, the Firestore rules below are set to fully open
(`allow read, write: if true`). That's what makes "anyone with the link" work. The
tradeoff: since a Firebase project's client config is never actually secret (it's
visible in the built JavaScript), open rules mean anyone who extracts that config
could, in theory, read or write your Firestore data directly — not just through your
tracker's UI. For an internal tool this is a common and reasonable tradeoff, just
worth knowing. If that ever becomes a concern, the fix is to add some form of gate back
(Google sign-in, a shared passphrase, an email-domain check in the rules) — happy to
add that back in if you ever want it.

## What you get

- Same tracker UI you already saw: search, completeness rings, click-through stat
  filters, status/priority/type badges, attachments, notes.
- Real-time sync via Firestore — when one person adds or edits a POS, everyone
  else sees it update within a second or two, no refresh needed.
- **In Progress – Key Tasks**: a lightweight task list at the top (task name,
  restaurant, priority, multiple Jira/SRE links, an "open for X days" badge, and
  a way to mark tasks done which moves them into a collapsed Completed section).
- **Mark as completed** on any "Ready for Go Live" POS — pulls it out of the main
  tracker entirely into a collapsed "Completed integrations" section.
- **Ongoing integrations** view — every POS that isn't "Ready for Go Live" yet, with
  status tabs to narrow it down further, and sorting by GMV or Priority.
- **CSV export** on "Ready for go live", "Needs attention", and "Ongoing
  integrations" — a plain spreadsheet safe to hand to the sales team.
- **A notification bell** for new integration requests coming from your Slack bot
  — see "Connecting your integration bot" below.

## Connecting your integration bot

Your Slack bot connects to Firestore directly using the Firebase Admin SDK (see the
accompanying `bot.py`) — this uses trusted server credentials and works regardless of
the Firestore rules above. Setup:

1. In Firebase Console → gear icon → **Project settings → Service accounts** →
   **Generate new private key**. This downloads a JSON file — treat it like a
   password (don't commit it to git), same as you already do for `credentials.json`.
2. Put that file next to your bot, and either name it
   `firebase-service-account.json` or point `FIREBASE_CREDENTIALS_PATH` in your
   `.env` at wherever you put it.
3. `pip install firebase-admin`
4. Replace your bot's `bot.py` with the updated version included here — changes are
   marked with `# --- NEW: ... ---` comments so you can diff them against your
   current file if you'd rather patch it by hand.
5. Restart the bot. Submitting a new integration request in Slack will now show up
   under the bell icon in the tracker, pre-filled with the restaurant name, tech
   contact emails, the Jira ticket link, and a note with who requested it and the
   GMV as reported in Slack.

## 1. Create a free Firebase project (~5 minutes)

1. Go to <https://console.firebase.google.com> and click **Add project**. Free tier
   (Spark plan) is enough for this.
2. Once created, in the left sidebar go to **Build > Firestore Database** →
   **Create database** → choose a region close to your team → start in
   **production mode**.
3. Click the gear icon → **Project settings** → scroll to **Your apps** → click
   the **</>** (Web) icon → give it any nickname → **Register app**. Firebase
   will show you a `firebaseConfig` object with your keys.
4. Open `src/firebase.js` in this project and paste your values into the
   `firebaseConfig` object (replace the `YOUR_...` placeholders).

(There's no Authentication step needed — this version skips sign-in entirely.)

## 2. Set Firestore rules

In **Firestore Database > Rules**, replace the rules with this, then click
**Publish**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;
    }
  }
}
```

See the security note above for what this means in practice.

## 3. Run it locally

```bash
npm install
npm run dev
```

Open the local URL it prints and try adding a POS — no login needed.

## 4. Deploy so your team can use it

Pick whichever of these you're more comfortable with — all three are free.

### Option A — Vercel or Netlify (easiest)

1. Push this folder to a GitHub repo.
2. On [Vercel](https://vercel.com) or [Netlify](https://netlify.com), "Import
   project" from that repo. Framework preset: **Vite**. No environment variables
   needed — the Firebase config lives in the code, which is normal for Firebase.
3. Share the resulting link (e.g. `your-tracker.vercel.app`) with your team.

### Option B — GitHub Pages

1. Push this folder to a GitHub repo.
2. Install the deploy helper once: `npm install` (it's already in
   `package.json`'s devDependencies as `gh-pages`).
3. Run:
   ```bash
   npm run deploy
   ```
   This builds the app and pushes the `dist` folder to a `gh-pages` branch.
4. In your repo on GitHub: **Settings → Pages** → under "Build and deployment",
   set Source to **Deploy from a branch**, branch **gh-pages**, folder **/ (root)**
   → **Save**.
5. GitHub will give you a URL like `https://your-username.github.io/repo-name/`
   after a minute or two. Share that with your team.
6. Whenever you want to push updates later, just run `npm run deploy` again.

`vite.config.js` in this project is already set up with a relative base path so
the build works correctly at a GitHub Pages subpath — no extra config needed.

## Notes

- Data lives in Firestore under a `posRecords` collection (one document per
  POS), a `keyTasks` collection (the Key Tasks section), a `meta/assignees`
  document (the assignee dropdown list), and an `incomingRequests` collection
  (the notification bell). You can browse/edit any of it directly in the
  Firebase Console if you ever need to.
- "Clear all data" in the app deletes every POS record for the whole team —
  there's a confirmation step, but there's no undo.
- Free tier limits (Spark plan) are generous for a team tool like this —
  50K document reads/day, 20K writes/day, 1GB storage — you won't come close
  with a POS tracker.
