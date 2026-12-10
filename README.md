# PSNA Auditorium Booking System

A web app (also installable as a PWA) for booking college auditoriums.

**How a booking works**

1. A **department** checks the calendar for a free date, gets a permission letter signed by the Principal (offline), then submits the request with the signed letter attached (poster optional).
2. The **Dean** approves or rejects it. Approval confirms the date; it shows as booked to every other department.
3. The **Hall Admin** assigns enrolled **technicians**, who see the event in their own login.
4. If the department does not turn up, a technician or the Hall Admin reports it to the Dean, who can forward the report to the **Principal** and **Management**.

The Principal and Management can also book (letter and poster optional; the Dean still approves) and see every booking with per-department counts and filters.

- **Frontend:** React 19 + Vite + Tailwind (`frontend/`)
- **Backend:** Node.js + Express + PostgreSQL (`backend/`)

## Prerequisites

- Node.js 20 or newer
- PostgreSQL 14 or newer, running locally

## 1. Clone and install

```bash
git clone https://github.com/NiveshVar/psna-audit-booking.git
cd psna-audit-booking

cd backend && npm install
cd ../frontend && npm install
```

## 2. Configure `backend/.env`

Copy the example file:

```bash
cd backend
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

Then edit `backend/.env`:

| Variable | What to put |
|---|---|
| `DB_HOST`, `DB_PORT` | `localhost`, `5432` |
| `DB_USER`, `DB_PASSWORD` | Your local PostgreSQL username and password |
| `DB_NAME` | `auditorium_db` (created automatically in step 3) |
| `JWT_SECRET` | Any long random string. To generate one: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `SMTP_*` | Leave the Ethereal defaults: emails are simulated and preview links print in the console. To send real mail, use a Gmail App Password (instructions are in `.env.example`). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Optional, only needed for push notifications. Generate with `npx web-push generate-vapid-keys`. |

**Never commit `.env`.** It is already in `.gitignore`.

## 3. Create the database and tables (first time only)

```bash
cd backend
npm run db:init
```

This **creates the `auditorium_db` database automatically** if it doesn't exist, then creates the tables and seeds the auditoriums and departments. You don't need to open pgAdmin.

> ⚠️ `db:init` recreates all tables. To protect real data, it refuses to run if the database already has users. To deliberately wipe and reset, run `npm run db:init -- --force`.

## 4. Run (required)

Run the backend and frontend in two terminals:

```bash
# Terminal 1
cd backend
npm run dev        # API at http://localhost:5000  (health check: /api/health)

# Terminal 2
cd frontend
npm run dev        # App at http://localhost:5173
```

The frontend forwards `/api` requests to `http://localhost:5000`, so it needs no `.env` of its own.

## 5. First login (required)

The **Hall Admin** is the system administrator: it creates every other account (departments, Dean, Principal, Management, technicians) and manages halls and session timings from **Administration**.

No default password is created. Create (or reset) the Hall Admin account from the `backend` folder:

```bash
npm run admin:reset -- admin@yourcollege.edu "a-strong-password" "Hall Admin"
```

Then sign in under **Management** on the sign-in page. Everyone else signs in with their full email and password: departments under **Department**, and the Dean, Principal, Hall Admin, Management and technicians under **Management**.

The same command resets a forgotten Hall Admin password.

## Optional: open it on a phone with a Cloudflare Tunnel

Not required. Steps 1–4 (backend + frontend) are all you need to run the app on your computer. Use this only to try the app on a phone, or to install it as a PWA. Installing needs HTTPS, and the tunnel provides it.

1. Install `cloudflared` (one time): https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
   - Windows: `winget install --id Cloudflare.cloudflared`
2. Keep the backend and frontend running (step 4).
3. In a third terminal:
   ```bash
   cloudflared tunnel --url http://localhost:5173
   ```
4. Open the `https://xxxx.trycloudflare.com` link it prints on your phone. To install the app, use **Add to Home screen** in the browser, or the install prompt in the app.

The link changes every time you start the tunnel. No config changes are needed: the frontend and backend already accept any `*.trycloudflare.com` address.

## Deploy for free (Render + Neon)

One Render web service runs the API **and** serves the built frontend, so the whole app is on one address. The database is Neon's free PostgreSQL (Render's free database is deleted after 30 days). Posters, letters and hall photos are stored in PostgreSQL, so no extra file storage is needed.

1. **Database:** create a free project at neon.tech and copy its connection string (`postgresql://...?sslmode=require`).
2. **Copy your data (optional):** to keep your current users and bookings, from a machine with PostgreSQL tools:
   ```bash
   pg_dump --no-owner --no-acl -d auditorium_db -f backup.sql
   psql "<neon connection string>" -f backup.sql
   ```
   To start empty instead, run `DATABASE_URL="<neon connection string>" npm run db:init` in `backend`, then `npm run admin:reset -- <email> <password>`.
3. **App:** on render.com choose **New → Blueprint**, pick this GitHub repo; it reads `render.yaml`. Fill in the secrets it asks for: `DATABASE_URL`, `SMTP_USER`, `SMTP_PASS` (Gmail app password), `EMAIL_FROM`, `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`. `JWT_SECRET` is generated for you.
4. Open `https://<service-name>.onrender.com`. Every push to `main` redeploys automatically.

Free-tier notes: the service sleeps after about 15 minutes without visitors, so the first visit then takes 30–60 seconds (a free pinger such as UptimeRobot hitting `/api/health` every 10 minutes keeps it awake). If emails do not arrive, the host may block SMTP ports; switch to an HTTP email service such as Brevo.

## Backups

A backup is one file holding **everything** (logins, bookings, signed letters, posters, hall photos, reports, notifications) from the start up to the moment it is taken. Each backup is complete on its own: the newest file is all you need.

**In the app (Dean and Hall Admin):** open **Backup** and press **Download backup**. A reminder appears when no backup has been taken for 15 days. Keep the files on a secure college drive; they contain personal data.

**From the project (whoever maintains the server):**
```bash
cd backend
npm run db:backup                          # live database (NEON_URL in backend/.env) -> backend/backups/
npm run db:backup -- --local               # local database
npm run db:restore -- <file>               # REPLACES all data in the live database (asks you to type RESTORE)
npm run db:restore -- <file> --local       # into the local database
```
`backend/backups/` is never committed. A restore runs in one transaction: a damaged or incomplete file is refused and nothing changes. Restoring into a brand-new empty database works too (the tables are created first). If the network refuses to look up the database address, the commands look it up through public DNS automatically.

## Project structure

```
backend/
  server.js              Express entry point
  src/config/            DB, email, security config
  src/controllers/       Route handlers
  src/routes/            API routes
  src/services/          Booking, email, notification, push logic
  src/db/                schema.sql, initDb, autoMigrate, one-off scripts
frontend/
  src/components/        Pages and dashboards
  src/context/           Booking and notification state
  src/services/api.js    API client
  public/                Images, PWA manifest, service worker
```
