# Cloud backup helper (optional)

Cloud backup lets the app save backups to **Google Drive** or **OneDrive** by itself. You only need this if you
want cloud backup; everything else, including file backups, works without it.

## Why a helper is needed

Google and Microsoft only give long-lasting sign-ins to apps that can keep a **client secret**. Anything inside a
web app can be read by anyone who opens it, so the secret can't go there (the same rule as AI keys). `worker.js`
is a small Cloudflare Worker that:

- keeps the client secrets (as Cloudflare secrets, never in this repository),
- runs the sign-in and stores each phone's long-lasting sign-in in Cloudflare KV, under a scrambled (SHA-256) key,
- gives the phone only a random connection code, which the phone swaps for a 1-hour access token when it backs up,
- only answers requests from your app's address,
- deletes the stored sign-in when you tap Disconnect.

Backups go straight from the phone to the drive. The helper never sees your data.

The app asks for the smallest access each drive offers:

| Drive | Permission | What it can reach |
|---|---|---|
| Google Drive | `drive.file` | Only files this app created ("Fuel Tracker backups" folder) |
| OneDrive | `Files.ReadWrite.AppFolder` | Only its own folder, Apps → (app name) |

## Order of jobs

1. Deploy the Worker (below). You need its address for steps 2 and 3.
2. Register with **Google** (easiest, recommended first).
3. Optionally register with **Microsoft** for OneDrive. You can do this later; the app just shows an error if
   someone picks OneDrive before it's set up.

## 1. Deploy the Worker (free)

1. Sign in at dash.cloudflare.com → **Workers & Pages** → **Create** → **Create Worker**. Name it e.g.
   `fuel-tracker-cloud`, deploy, then **Edit code**, paste in all of `cloud/worker.js`, and **Deploy**.
   Its address looks like `https://fuel-tracker-cloud.<you>.workers.dev`.
2. **Storage & Databases → KV → Create** a namespace called `fuel-tracker-tokens`.
3. Worker → **Settings → Bindings → Add → KV namespace**: variable name `TOKENS`, namespace `fuel-tracker-tokens`.
4. Worker → **Settings → Variables and Secrets**: add `APP_URL` (type Text) = your app's address with the trailing
   slash, e.g. `https://yourname.github.io/fuel-tracker/`.

Your sign-in redirect address, used in both registrations, is the Worker address plus `/auth/callback`, e.g.
`https://fuel-tracker-cloud.<you>.workers.dev/auth/callback`.

## 2. Google Drive

1. console.cloud.google.com → create a project (e.g. "Fuel Tracker").
2. **APIs & Services → Library** → search **Google Drive API** → **Enable**.
3. **Google Auth Platform** (OAuth consent screen) → Get started: app name "Fuel Tracker", your email,
   audience **External**.
4. **Data access → Add or remove scopes** → add `.../auth/drive.file` only. It's a non-sensitive scope, so
   Google doesn't need to review the app.
5. **Audience → Publish app** (move it to **In production**). This matters: while the app is in "Testing",
   Google signs it out every **7 days**. You'll see an "unverified app" style notice when signing in; that's
   expected for a personal app. Tap Advanced/Continue.
6. **Clients → Create client** → type **Web application** → under **Authorised redirect URIs** add your
   `.../auth/callback` address → Create. Copy the **Client ID** and **Client secret**.
7. In the Worker's Variables and Secrets add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (type **Secret**).

## 3. OneDrive (Microsoft)

Note: Microsoft has been moving app registration into **Microsoft Entra ID**. A personal Microsoft account may
not be able to register apps on its own any more; you may need a free Azure account (which creates a directory
for you) first. If the portal refuses, set up Google only.

1. entra.microsoft.com (or portal.azure.com → **App registrations**) → **New registration**.
2. Name "Fuel Tracker". **Supported account types: Personal Microsoft accounts only.**
   Redirect URI: platform **Web**, your `.../auth/callback` address. Register.
3. Copy the **Application (client) ID**.
4. **Certificates & secrets → New client secret** → pick the longest expiry (up to 24 months) → copy the
   **Value** straight away (it's only shown once). Put a reminder in your calendar to renew it before it expires.
5. **API permissions → Add → Microsoft Graph → Delegated**: add `Files.ReadWrite.AppFolder` and
   `offline_access`.
6. In the Worker add `MS_CLIENT_ID` and `MS_CLIENT_SECRET` (type **Secret**).
   If you chose "work or school and personal accounts", also add `MS_TENANT` = `common`.

## 4. Connect the app

In the app: **Settings → Cloud backup** → choose the drive → enter the Worker address → **Connect**. Sign in
and allow access. You come back to Settings with "Connected", and the first backup runs straight away.

## Troubleshooting

- **"isn't set up on the helper yet":** that drive's ID and secret aren't in the Worker's settings.
- **redirect_uri_mismatch:** the redirect address in Google or Microsoft must match exactly, including `https://`
  and `/auth/callback`, with no trailing slash.
- **"Sign in again" in the app:** the sign-in was withdrawn (password change, access removed, Google app still in
  Testing after 7 days, or Microsoft secret expired). Tap Disconnect, then Connect.
- **Moved the app to a new address:** update `APP_URL` in the Worker.

## Costs and limits

Cloudflare's free plan covers this easily (a few requests per backup). Google Drive and OneDrive use your normal
storage. Each backup without photos is small; with photos it's roughly the size of your photos.
