# World Conference on Ethical AI: event platform

Landing page + registration + attendee ticket pages + admin dashboard for Knowvio AI's
**World Conference on Ethical AI** (Sat 19 Dec 2026, 6:00 PM WAT, live on Zoom & YouTube).

## What's inside
| Path | What it is |
|---|---|
| `/` | Animated landing page: hero with live countdown and rotating globe, event rollout stats, about, speakers, agenda, who should attend, how to join, registration, partners, FAQ |
| `/ticket/<CODE>` | Each attendee's personal ticket page: ticket card, local-time countdown, Zoom/YouTube join buttons, calendar invite, print |
| `/admin` | Admin dashboard: stats, registrations (search, CSV export, delete), speakers, agenda, partners, event settings |

Speakers, agenda and partners show animated "revealing soon" placeholders until the admin adds them.
Zoom/YouTube links are set in **Admin → Settings** and only appear on registered attendees' ticket pages.

## Run locally
```bash
npm install
cp .env.example .env     # set ADMIN_PASSWORD and JWT_SECRET
npm start                # http://localhost:3000  (admin at /admin)
```
Locally it uses a SQLite file in `./data` (Node 22.13+). Set `DATABASE_URL` to use PostgreSQL.

## Deploy to Railway
1. Push this folder to a GitHub repo.
2. In Railway: **New Project → Deploy from GitHub repo**, then **+ New → Database → PostgreSQL**.
3. On the web service, add variables:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET` (long random string)
   - `PUBLIC_URL` = your domain (used in emails)
4. Generate a domain (or attach e.g. `wceai.knowvioai.com`). Tables are created automatically on first start.

## Confirmation emails (optional)
Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`. Without them, registration still works; attendees just don't get an email.

## Notes
- Speaker photos and partner logos are resized in the browser and stored in the database, so no file storage/volume is needed.
- Security: rate-limited registration and login, honeypot spam field, httpOnly admin session cookie, CSP headers, CSV-injection-safe exports.
- Event date, theme, stats numbers, contact email and socials are all editable in Admin → Settings.
