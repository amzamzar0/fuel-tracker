# Fuel Tracker

A personal vehicle and fuel tracker for iPhone, installed from the browser as a home-screen app (a PWA).
Your data stays on your device. No account, no ads, no tracking.

Current stage: **7 of 8, optional AI.** Fuel logging, MPG, statistics, maintenance, reminders, backup and export all work without AI. The Dashboard now shows free insights worked out on your device, and you can optionally connect Claude or OpenAI to ask questions about your data. Installation and hosting come next.

> Your data is saved in the browser you use. That means Safari on your phone and the installed home-screen app keep **separate** data. Testing over Wi-Fi from `npm run dev` uses a different address again. Use the installed app for your real records (Stage 8), and treat anything entered while testing as test data.

## What you need

- [Node.js](https://nodejs.org) version 20 or newer (the LTS installer is fine).
- A code editor. VS Code is a good free choice.

## Run it

Open a terminal in this folder and run:

```bash
npm install      # first time only: downloads the libraries into node_modules/
npm run dev      # starts a live preview
```

The terminal prints two addresses:

- `Local: http://localhost:5173/` opens the app on your computer.
- `Network: http://192.168.x.x:5173/` opens it on your iPhone, provided the phone is on the same Wi-Fi.

Save any file and the page updates by itself.

Installing to the home screen and working offline both need HTTPS, so they only work once the app is hosted (Stage 8).

## Windows and Visual Studio

Visual Studio keeps its own `.vs` folder locked while the project is open. Vite is set to ignore that folder in `vite.config.ts`, under `server.watch.ignored`. Without that setting, `npm run dev` crashes with `EBUSY: resource busy or locked`. If you see a similar error for another folder, add it to that list.

You don't need to run the terminal as Administrator. A normal Command Prompt or PowerShell works.

## Other commands

| Command | What it does |
| --- | --- |
| `npm test` | Runs the automatic tests in `tests/` |
| `npm run typecheck` | Checks the TypeScript for mistakes without building |
| `npm run build` | Builds the finished app into `dist/`, ready to host |
| `npm run preview` | Serves the built `dist/` folder so you can check it |

## How the code is organised

```
src/
  main.tsx            starts the app and applies the theme
  app/                app shell: tab bar, router (#/fuel etc.), theme, icons
  ui/                 reusable building blocks: Screen, Card, Stat, List, Row, Button, fields, Sheet
  features/           one folder per tab: dashboard, fuel, stats, vehicles, settings
  domain/             PURE logic with no database or screen code:
    mpg.ts            splits fill-ups into full-to-full tanks and works out UK MPG
    summary.ts        Dashboard figures (weighted average MPG, cost per mile, totals)
    stats.ts          Statistics figures (series, comparisons, best/worst)
    filters.ts        fuel history filters
    reminders.ts      what is due, how soon, and when the next one falls
    categories.ts     cost/reminder types with their usual repeat intervals
    ics.ts            calendar files for Add to Calendar
    backup.ts         backup file format, checking files, merging records
    csv.ts            spreadsheet exports and UK tax years
    units.ts          UK gallons, pence, number parsing and formatting
    types.ts          the shape of each stored record
  data/               IndexedDB via Dexie:
    db.ts             the schema (read the comment before ever changing it)
    repositories/     save, edit, delete and list functions for each table
    hooks.ts          live data for screens; they update by themselves after a save
    backupService.ts  back up, restore, CSV export and delete-all
    financeExport.ts  Excel workbook and accountant pack (.zip), with your "What to include" choices
  ai/                 OPTIONAL AI layer (domain/ never imports it, so it can be deleted):
    types.ts          settings, the provider interface, shared shapes
    service.ts        the only entry point: on/off check, keys, building requests
    context.ts        the data summary that is sent, with your privacy choices
    tools.ts          functions the AI can call for exact figures (run on your device)
    insights.ts       free rule-based insights (no AI, no internet)
    prompts.ts        instructions given to the AI
    providers/        anthropic.ts (official Claude SDK), openai.ts (Chat Completions)
  cloud/              OPTIONAL cloud backup: drives.ts (Google Drive and OneDrive, own files only),
                      service.ts (connect, back up, restore, automatic backups)
proxy/                optional Cloudflare Worker that keeps your API key off the phone
cloud/                optional Cloudflare Worker for cloud backup sign-ins (setup: cloud/README.md)
  styles/tokens.css   every colour and size, with light and dark values
  styles/base.css     layout and component styles
public/icons/         app icons (regenerate with: python3 scripts/make-icons.py)
tests/                automatic tests
```

## How MPG is calculated

A tank runs from one **full** fill to the next. The miles are counted between those two full fills, and the litres are everything bought after the first full fill, partial top-ups included. UK MPG = miles ÷ (litres ÷ 4.54609).

Nothing is stored. Results are recalculated from your fill-ups every time, so editing or deleting one fixes all the figures.

| Badge | Meaning |
| --- | --- |
| green `50.0 mpg` | Confirmed full-to-full tank, counted in averages |
| `Est.` | Something looks doubtful, such as readings out of order, more litres than the tank holds, or MPG outside 10–120. Not counted in averages |
| `No MPG` | Can't be calculated: a fill-up was missed, the distance is unknown, or the odometer went backwards |
| `In progress` | Fuel added since your last full fill |
| `Starting point` | Your first full fill and anything before it |

`tests/mpg.test.ts` checks all of this, including the Morrisons + Texaco example (2 L + 36.16 L over 420 miles = 50.0 MPG). Run `npm test` after any change to the engine.

## More than one vehicle

Tap the vehicle button under any screen's title to switch cars, or to add one (a new car becomes
the current one). Fuel, Statistics, costs and the Dashboard figures follow the chosen car.
Reminders are shared: the Dashboard and Vehicle tab always list every car's reminders, each
labelled with its car. With two or more cars, Statistics has a **Compare vehicles** view that shows
MPG, cost per mile, spend and miles side by side, with the best figure in green. Each car gets a
colour, which you can change when editing it. Deleting a car also removes its reminders, but
keeps its maintenance receipts.

## Use the app for (tabs)

Settings > Use the app for chooses which tabs show at the bottom and which screen the app opens on:
**Fuel and MPG** (Dashboard, Fuel, Statistics, Vehicle, Settings), **Business expenses** (Receipts, Vehicle,
Settings), **Everything** (all six), or **Custom** (switch tabs on and off). It's saved on each phone,
not in backups. Nothing is deleted when tabs are hidden, and Settings always stays.

## Receipts and tax (self-employed, actual costs)

Open **Receipts and tax** from the Dashboard or Settings.

- **People:** tap **+ Person** to add someone (e.g. Dad). Each person has their own receipts,
  vehicles (set "Belongs to" when editing a vehicle), mileage log and tax-year totals.
- **Receipts:** photo, date, amount, category, who was paid and a business-use %. Photos are shrunk
  (usually 150-400 KB) and kept on the device and in backups.
- **Read from photo:** after you add a photo, the app fills in the shop, date, total, category and
  (for fuel) litres. Filled-in fields are highlighted until you check or change them, and your own typing is
  never overwritten. Reading happens **on the phone** (Tesseract, free and private; the reader is about 7 MB,
  downloaded the first time and then kept for offline use). If AI is set up, you're asked each time whether to
  read on the phone or **with AI** (usually more accurate; only that photo is sent).
- **Business use:** each vehicle has a business % (e.g. 60%). Its fill-ups and running costs count
  at that share. A receipt can override it; receipts with no vehicle (e.g. parking) count at 100%.
- **Business trips:** a simple mileage log. Compared with the miles each vehicle did in the tax
  year, it suggests a business % you can apply with one tap.
- **Totals:** per UK tax year (6 April to 5 April), by category, paid and business share.
- **Income and profit:** log money coming in (amount, date, who paid, what for). The Receipts screen shows
  income, profit (income minus business costs) and a rough "put aside for tax" figure: Income Tax plus Class 4
  National Insurance at 2026-27 rates, assuming no other income. Pick England, Wales and NI or Scotland rates.
- **Export:** Settings → Export spreadsheets. Under **What to include**, choose fuel, other costs, income,
  business mileage, a sheet per month and receipt photos. Then:
  - **Accountant pack (.zip):** one folder with the Excel workbook, every receipt photo named by date, place and
    amount (e.g. `2026-12-12 Shell £57.33.jpg`), and a short "Read me". The workbook's photo column gives each file
    name, so your accountant can match rows to photos.
  - **Excel workbook (.xlsx):** summary (income, profit, rough tax, totals by month and category), every payment
    by date, income and mileage sheets, and a sheet for each month.
  - CSV files for receipts, income, the tax summary and the mileage log.

This is a record-keeping aid for "actual costs" claims, not tax advice.

## Reminders

- A reminder can have a due date, a due mileage, or both. Whichever comes first counts.
- It shows as **Due soon** within its notice period (30 days by default, or 500 miles), and **Overdue** after that.
- Current mileage is the highest reading the app knows about: from your fill-ups, your maintenance records, or the vehicle's own odometer field.
- When you **Mark as done**, you can log the cost in History in the same step. If the reminder repeats, the next one is created for you:
  - MOT, insurance, road tax and parking permits keep their anniversary date, so an MOT done a few weeks early is still due on the same date next year.
  - Services and oil changes count from the day and mileage they were actually done.
- **Add to Calendar** creates a calendar event that alerts you at 9 AM, a few days before the due date. That way you're reminded even when the app is closed. Web apps can't send their own notifications without a server.

## Updating the app and your data

- The database upgrades itself. Stage 5 added version 2 of the schema, which brings people and indexes for costs. Your existing vehicle and fill-ups carry over untouched. Never edit an existing `version()` in `src/data/db.ts`; always add a new one.
- After you install a new version, the app may open the previous version one more time while it updates in the background. Close it and open it again to get the new one.

## Backups, moving your data and exports

**Your data lives in one browser at one address.** Safari at `http://192.168.x.x:5173`, Safari at your hosted address, and the installed home-screen app each have their own separate storage. To move data between them:

1. In the old place, go to **Settings → Back up now** and save the `.json` file to Files or iCloud Drive.
2. In the new place, go to **Settings → Restore from backup**, pick the file, and choose **Merge**.

**Merge** (recommended) keeps what's already there and adds what's in the backup. Where both have the same record, the most recently changed copy wins, and a deletion counts as a change. Running the same merge twice changes nothing. **Replace** wipes the device first and then loads the backup exactly.

The app checks a backup file completely before changing anything. Restores run as a single step, so a failed restore leaves your data untouched. Backups never include AI settings or keys.

**Spreadsheets:** Settings → Export spreadsheets offers three files. **All expenses** has fuel and other costs together, one row per payment, which is what a tax return needs. **Fill-ups** and **Maintenance and costs** give the full detail. Each can be filtered by person and by UK tax year (6 April to 5 April). Text that looks like a formula is exported as plain text, so a cell like `=...` can't run in Excel.

The Dashboard reminds you to back up every 2 weeks. You can change this in Settings.

**What to back up:** Settings → What to back up lets you leave out parts, for example receipt photos (the
biggest part) or income. Vehicles, people and settings are always included so a backup makes sense on its own.
A backup that leaves something out is a **partial backup**: its file name ends in `-partial`, the restore screen
says what it doesn't include, and restoring it (Merge or Replace) never touches the parts it doesn't include.
The same choice applies to file backups and cloud backups.

## Cloud backup (Google Drive or OneDrive, optional)

Settings → Cloud backup. Pick **Google Drive** or **OneDrive**, enter your helper's address, and tap Connect.
After that the app backs up by itself **when you open it, and a minute after you save something**, if anything has
changed and the last backup is at least 30 minutes old. iPhone web apps can't run in the background, so nothing
happens while the app is closed. It keeps the newest 10 backups (you can choose 5, 30 or 100) and only ever deletes
its own backup files. You can restore from the same sheet.

- **Google Drive:** files go in a folder called "Fuel Tracker backups". The app can only see files it created.
- **OneDrive:** files go in Apps → (your app name). The app can only see that folder.
- On the iPhone, both show up in the **Files** app once the Google Drive or OneDrive app is installed. A web app
  can't write to Files by itself without you tapping Save, which is why cloud backup goes through a drive.

**Why there's a helper:** Google and Microsoft only give long-lasting sign-ins to apps that can keep a secret,
and a web app can't. `cloud/worker.js` is a small free Cloudflare Worker that keeps the secret and your sign-in.
The phone only stores a random connection code. Disconnect deletes the sign-in from the helper. Setting it up is a
one-off job: see `cloud/README.md`. Cloud backup is entirely optional; file backups work without it.

## Statistics rules

- Charts only use what you recorded. Missing data stays missing and is never filled in.
- MPG and cost-per-mile charts use confirmed tanks only, and appear once there are 3 of them.
- The E5 vs E10 comparison only uses tanks filled entirely with one fuel type.
- Station prices are averaged by litres, so a 2 L top-up doesn't count as much as a full tank. The bars show how many pence per litre each station costs above the cheapest one.
- Best and worst tank ignore tanks under 50 miles.
- Chart.js only loads when you open Statistics, so the other screens stay quick.

## AI assistant (optional)

AI is **off by default**, and nothing is ever sent anywhere while it is off. The Dashboard's
"For you" insights are simple rules run on your device, free and offline, with or without AI.

When you switch AI on (Settings > AI assistant) and ask something:

- The app builds a **summary** of the current vehicle: recent tanks, MPG, monthly spend, station
  prices and, if you allow, maintenance and reminders. Tap **Preview what will be shared** to see it.
  Your number plate, notes and real station names are left out unless you switch them on.
  Station areas, record ids and the database itself are never sent.
- The AI can call a few **tools** (average MPG for a date range, spend, tanks, costs, station prices).
  These run on your phone using the same engine as the Dashboard, so the numbers it quotes are the
  app's own. The answer lists which tools were used.
- Real station names are put back into answers on your phone, after the answer arrives.

### Where your API key goes (the honest version)

A web app cannot hide a secret from someone who has access to the browser it runs in. So:

| Option | How it works | Security |
| --- | --- | --- |
| Off (default) | No AI | Nothing to protect |
| My proxy (recommended) | Your own free Cloudflare Worker holds the key; the app sends an access code you can change | Key never on the phone. A lost phone is cut off by changing the code |
| This device | The key is saved in this browser | **Not secure.** Use a key with a low spending limit and remove it when not needed |

Either way, keys and access codes are never in the code, Git, backups or exports, and
**Remove saved keys and codes** deletes them from the device. Set up the proxy with
[proxy/README.md](proxy/README.md).

Costs: you pay the provider directly per request. A question costs a fraction of a penny to a
few pence depending on the model; Claude Haiku and GPT-5.4 mini are the cheapest options.
Claude Opus 5.6 requires your Anthropic account's standard 30-day data retention, so pick another
model if your account is set to zero data retention.

## Design notes

- Colours follow Apple's system palette. To change the accent colour, edit `--accent` in `styles/tokens.css`.
- Text inputs use a 17px font size, because iPhone zooms in on any input below 16px.
- On screens 900px and wider, the bottom tab bar becomes a side rail. This covers iPad landscape and desktop.
- The theme choice (Auto, Light or Dark) is saved in `localStorage`. It is only a display preference; your fuel data will live in IndexedDB.


## Publishing (GitHub Pages)

`.github/workflows/deploy.yml` publishes the app every time you push to `main`. It runs `npm ci`,
`npm test` and `npm run build`, then deploys `dist/`. If a test fails, nothing is published.

One-time setup: make the repository public, then go to Settings > Pages and set Source to "GitHub Actions".
The app is then at `https://<your-username>.github.io/fuel-tracker/`. The build uses relative paths
(`base: './'`), so the repository can have any name.

Installed on an iPhone (Safari > Share > Add to Home Screen > Open as Web App), the app has its own
storage, separate from Safari. Move data in with Settings > Back up now, then Restore > Merge in the installed app.
