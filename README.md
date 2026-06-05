# Advance New Order

A workflow tool for the Advance Local Matchcraft client. Scrapes filtered orders from the Matchcraft Superadmin via a Chrome extension, then dispatches one templated email per order to the fulfillment team. Every send is permanently logged.

**Architecture:** Chrome extension → local web app (Docker) → Google Apps Script → Gmail

---

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running
- Google account with access to [Google Apps Script](https://script.google.com)
- Chrome browser

---

## Step 1 — Deploy the Google Apps Script

This is a one-time setup. The script acts as the email sender using your Google identity.

1. Go to [https://script.google.com](https://script.google.com) and create a **New project**.
2. Replace the default `Code.gs` content with the code from [`docs/apps-script.gs`](docs/apps-script.gs) in this repo.
3. Leave the `SECRET` line as-is for now — you will fill it in after Step 3.
4. Click **Deploy → New deployment**:
   - Type: `Web app`
   - Execute as: `Me`
   - Who has access: `Anyone`
5. Approve the OAuth scopes when prompted (the script needs to send email on your behalf).
6. Copy the **deployment URL** — you will need it in Step 3.

> **Important:** Always use **Deploy → New deployment** — never edit an existing deployment. Editing existing deployments has been observed to silently keep stale access settings.

---

## Step 2 — Run the App

```bash
# Clone the repo
git clone https://github.com/mufty851/advance-new-order.git
cd advance-new-order

# First run (builds the Docker image — takes 5–10 minutes)
docker compose up --build

# All subsequent runs (seconds)
docker compose up

# Stop
docker compose down
```

The app runs at **http://localhost:3001**

> The SQLite database (`advance.db`) is created automatically on first run and persisted via a Docker volume mount — your data survives container restarts.

---

## Step 3 — Configure the Apps Script Connection

1. Open **http://localhost:3001** in Chrome.
2. Go to **Settings**.
3. Click **Generate Secret** — this creates a shared secret stored in the local database.
4. Paste the **Apps Script URL** from Step 1 into the URL field.
5. Click **Save**.
6. Go back to your Apps Script project, replace `PASTE_THE_SAME_SECRET_HERE` with the generated secret, and **redeploy** (Deploy → New deployment again).
7. Back in the app Settings, click **Test connection** — you should receive a test email in your Gmail inbox confirming the pipeline works end-to-end.

---

## Step 4 — Install the Chrome Extension

1. In the app, go to the **Extension** page.
2. Click **Download Extension (.zip)** and unzip the downloaded file.
3. Open `chrome://extensions` in Chrome.
4. Enable **Developer mode** (toggle, top right).
5. Click **Load unpacked** and select the unzipped folder.
6. Pin the extension to your toolbar for easy access.

---

## Step 5 — Import Orders & Send Emails

1. Log in to [Matchcraft Superadmin](https://superusers.advertiserreports.com).
2. Navigate to **Manage → Campaigns** and apply your desired Tag filter, then click **Search**.
3. Click the extension icon in Chrome:
   - **Preview rows on this page** — shows detected headers and a sample row without sending anything. Run this first to confirm the scraper is reading the table correctly.
   - **Scrape this page → Send to App** — scrapes all visible rows and pushes them to the app.
4. In the app, open the new import batch from the **Home** page.
5. Select a template and click **Send to Fulfillment** — the app sends one email per order and logs every result.

---

## Email Quotas

| Account type | Daily send limit |
|---|---|
| Google Workspace | 1,500 emails/day |
| Free Gmail | 100 emails/day |

---

## Troubleshooting

**Docker daemon not running**
Open Docker Desktop and wait for it to fully start before running `docker compose up`.

**Port 3001 already in use**
Another process is using the port. Either stop that process or change the port in `docker-compose.yml` and `server/index.js`.

**Extension scrapes wrong columns / no data**
Click **Preview rows on this page** first. If the headers look wrong, the Superadmin table layout may have changed — open an issue with an HTML snapshot of the table.

**Test connection fails**
- Confirm the secret in Apps Script matches exactly what was generated in Settings.
- Make sure you deployed a **new** deployment (not edited an existing one) after updating the secret.
- If on Google Workspace, check that your org policy allows Apps Script web app deployments.
