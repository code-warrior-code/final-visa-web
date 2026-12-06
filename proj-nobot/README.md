# Safar Visa Consultancy - Website + Admin Panel

Node/Express + Socket.io + Sequelize (SQLite locally, PostgreSQL on Render).

## Run locally
```bash
npm install
cp .env.example .env      # then edit ADMIN_PASSWORD etc.
npm start                 # http://localhost:3000   (admin: /admin.html)
```

## What it does
- **Website**: services, inquiry form, **appointment booking** (live free slots, no double booking)
- **Events**: every action (`page_visit`, `form_submitted`, `appointment_booked`, `appointment_confirmed`, `appointment_cancelled`) is saved in the DB, shown live in the admin panel, and (for important ones) sent to Telegram. See `server/events.js`.
- **Admin panel** (`/admin.html`): appointments, inquiries, live events feed, confirm/cancel/delete, CSV export.

## Where to change things
| What | File |
|---|---|
| Office hours, slot times, visa types, office info | `server/config.js` |
| Add a new event / reaction | `server/events.js` (`emit`, `on`) |
| Admin login | env vars `ADMIN_USER`, `ADMIN_PASSWORD` |

## Deploy on Render
1. Push this folder to GitHub (`.gitignore` already excludes `node_modules`, `.env`, `data.sqlite`).
2. Render -> New -> **Blueprint** -> pick the repo (it reads `render.yaml`, creates the web service + PostgreSQL).
3. When asked, enter `ADMIN_PASSWORD` (and optionally the Telegram keys).
4. Open `https://<your-app>.onrender.com` and `/admin.html`.

Note: Render free web services sleep after ~15 min idle (first visit takes ~30-60 s), and free PostgreSQL expires after 30 days. For a real client, use a paid plan.

## Telegram alerts (optional, 3 minutes)
1. Telegram -> search **@BotFather** -> `/newbot` -> copy the token -> `TELEGRAM_BOT_TOKEN`.
2. Send any message to your new bot, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id` -> `TELEGRAM_CHAT_ID`.
