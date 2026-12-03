# Student Nest

Student Nest is a Zambia-focused student accommodation marketplace. The active frontend is now a React web app prepared for Vercel. It serves students and landlords; the existing Node/PostgreSQL backend and protected admin dashboard remain on Render.

## Start the Web App

```powershell
cd web-app
npm ci
npm run dev
```

Open the local URL printed by Vite. Requests under `/api` proxy to the existing Render API. For a local backend, copy `web-app/.env.example` to `web-app/.env` and set `API_PROXY_TARGET=http://localhost:5000`.

The web app supports campus/text/budget filtering, a map view of homes and campuses (Leaflet + OpenStreetMap, no API key; nearby homes merge into "N homes" pins that split apart as you zoom in), estimated walking and minibus times to campus, saved homes, property details, direct landlord contact, landlord registration and login, property creation and editing, room availability, and photo upload/cover/deletion. Payments remain manually verified in the existing admin dashboard.

**Deployment:** import the repository into a new Vercel project and set **Root Directory** to `web-app`, **Framework** to Vite, **Build Command** to `npm run build`, and **Output Directory** to `dist`. Redeploy the backend changes first: private landlord detail and property editing routes are required by the new management UI. See [Web launch guide](docs/WEB_LAUNCH.md).

## Project Structure

```text
web-app/                     Active React/Vite frontend (Vercel)
StudentNest/                 Node.js + Express backend
StudentNest/public/admin/    Web admin dashboard
docs/                        Project documentation
```

## Backend

The backend provides:

- Authentication and role-based JWT access
- Landlord/property APIs
- Photo upload through Cloudinary
- Admin APIs for approvals, listings, payments, accounts, logs, and stats
- Listing expiry maintenance

Run the backend:

```powershell
cd StudentNest
npm run dev
```

Default backend port:

```text
http://localhost:5000
```

## Web Admin

Open the admin dashboard:

```text
http://localhost:5000/admin
```

The web admin includes:

- Overview stats and recent activity
- Landlord review and approval/suspension
- Property review, completeness checks, photos, and expiry countdowns
- Manual payment recording for mobile money, bank transfer, cash, and other methods
- Admin logs and filters
- Admin accounts, access levels, and per-admin stats

Admin access levels:

- `owner`: full access, can create admins, change access levels, delete manager admins, and cannot be deleted.
- `manager`: operational admin access, cannot manage admin accounts or view other admins' stats.

On backend startup, if no owner exists, the first existing admin is assigned owner access automatically.

## Listing Publishing Flow

Recommended production flow:

1. Landlord submits a listing with details, rooms, and photos.
2. Admin reviews and approves or rejects the listing.
3. Landlord pays for the approved listing in the web app with MTN, Airtel or Zamtel mobile money (or an admin records a cash/bank payment).
4. The payment is confirmed automatically by the payment provider.
5. Listing becomes active and visible to students until expiry.

Student-facing listing APIs only return listings that are approved, active, and not expired.

When a landlord edits a listing, it is hidden until an admin reviews it. Approving it makes it live again straight away if it has paid time left. The end date does not change, so time spent in review still counts. Approving an unpaid or expired listing does not make it live.

## Mobile Money Payments

Landlords choose a plan on their listing page, enter their mobile money number and approve the prompt on their phone. Plans are defined in `StudentNest/src/config/listingPlans.js`:

| Plan | Price | Length |
| --- | --- | --- |
| Basic | K300 | 12 months |
| Premium (Featured label) | K750 | 12 months |

Payments go through [Lenco](https://lenco.co), which collects from MTN, Airtel and Zamtel with one integration. A confirmed payment activates the listing; paying again extends it from the current expiry.

To configure this on Render, open the `student-nest-api` web service, then go to **Environment** and add the variables below. Save changes to trigger a deploy. Keep `PAYMENT_PROVIDER` unset to leave the existing manual-payment flow in place; landlords continue to see “In-app payments are coming soon.”

Backend settings (Render environment):

| Variable | Value |
| --- | --- |
| `PAYMENT_PROVIDER` | `lenco` for real payments, `mock` for demos (no money moves), unset to switch in-app payments off |
| `LENCO_API_TOKEN` | API token from the Lenco Pay section of the Lenco dashboard |
| `LENCO_API_BASE_URL` | Optional. Defaults to `https://api.lenco.co/access/v2`; set Lenco's sandbox host while testing |

For sandbox testing, set `PAYMENT_PROVIDER=lenco`, use the sandbox API token in `LENCO_API_TOKEN`, and set `LENCO_API_BASE_URL` to the sandbox host Lenco provides. For live payments, use the live token and remove `LENCO_API_BASE_URL` so the documented production endpoint is used. Never put API tokens in source control.

In the Lenco dashboard's Lenco Pay settings, set the webhook URL to `https://student-nest-api.onrender.com/api/payments/webhooks/lenco`. Webhooks are verified with Lenco's `X-Lenco-Signature` header; the app also checks status directly with Lenco while the landlord waits, so payments confirm even if a webhook is delayed.

With `PAYMENT_PROVIDER=mock`, numbers ending in `1111111` (e.g. `0961111111`) succeed after a few seconds and any other number is declined. No money moves.

## Viewing Requests and WhatsApp Alerts

Students tap **Book a viewing** on a home's page, enter their name and WhatsApp number, pick a day (today to 60 days ahead) and a time of day (morning 8am–12pm, afternoon 12–4pm, evening 4–6pm), and can add a message. No account is needed.

- **Tap-to-send (works with no setup).** After booking, **Send request on WhatsApp** opens WhatsApp with the request already written to the landlord.
- **Landlord inbox.** Requests appear under **Viewing requests** on the landlord dashboard, waiting ones first. The landlord taps **Confirm** or **Decline** (with an optional note, e.g. "Ask for Jane at the gate") and then **Send confirmation on WhatsApp**, which opens a ready-written reply to the student.
- **Limits.** One waiting request per home per number, and at most five waiting requests per number. Only published homes can be booked.

### Automatic WhatsApp alerts to landlords

Landlords can also receive an automatic WhatsApp alert for every new request. Configure the backend (Render environment):

| Variable | Value |
| --- | --- |
| `WHATSAPP_PROVIDER` | `meta` for real alerts, `log` for a demo (alerts are written to the server log), unset for off |
| `WHATSAPP_TOKEN` | Permanent access token for the WhatsApp Business Cloud API |
| `WHATSAPP_PHONE_NUMBER_ID` | The sending number's ID from Meta's WhatsApp Manager |
| `WHATSAPP_TEMPLATE_VIEWING` | Approved template name (default `viewing_request`) |
| `WHATSAPP_TEMPLATE_LANGUAGE` | Template language code (default `en`) |
| `WEB_APP_URL` | Link used in alerts (default `https://student-home-iota.vercel.app`) |

WhatsApp only allows businesses to start a conversation with an **approved message template**. Create a *Utility* template named `viewing_request` whose body has four variables, for example:

> New viewing request on Student Nest: {{1}} would like to view "{{2}}" on {{3}}. Reply from your dashboard: {{4}}

The alert is sent after the request is saved; if WhatsApp fails, the booking still succeeds and the failure is recorded on the request.

## Scam Reporting

Every home page shows **Stay safe** tips (never pay before viewing; Student Nest never asks you to pay landlords through us) and a **Report this listing** option. Students choose a reason (asked for payment before a viewing, fake or unavailable, misleading details, impersonating the landlord, other), can add details, and may leave a private phone number for follow-up. No account is needed.

- Reports go to the admin portal's **Scam reports** tab, grouped by listing.
- **Reports never hide a listing by themselves.** Reporters' phone numbers aren't verified, so automatic hiding would let one person take down a competitor with made-up numbers. An admin reviews every report. Listings with three or more different numbers, or a report of being asked for money before a viewing, are marked **Urgent** and listed first. One number can't report the same listing twice while reports are open.
- Admins can **Hide while checking** (the listing disappears for students straight away while reports stay open), **Dismiss** unfounded reports (the listing shows again) or **Take down** the listing (unpublished, verified badge removed, must be re-approved). All are logged.
- The landlord sees "Hidden: under review after reports" on their dashboard.

## Tenant Reviews

Students who lived in a home can review it from the home's page: five ratings (overall, landlord, water & power, security, value for money), when they moved in and out, a written review, an optional display name, and a phone number.

- **No account; confirmed by an admin.** The phone number is never shown publicly; admins use it to confirm the stay before publishing (admin portal → **Reviews**). Reviews are moderated for honesty, not to remove negative but genuine feedback.
- **One review per phone number per home.** A rejected reviewer can submit again.
- **Landlord replies.** The landlord sees approved reviews on their listing page and can post one public reply (editable). Landlords cannot delete reviews.
- **Ratings on listings.** Cards show the average and count (e.g. ★ 4.5 (2)); the home page shows the average, a breakdown by category and every published review.

## Roommate Matching

Students looking to share a room post a short request at `/roommates/new`: first name, campus, monthly budget, optional move-in date, lifestyle tags, who they would share with, and a WhatsApp number. There are no student accounts:

- **Private link instead of a login.** Posting returns a one-time link (`/roommates/manage/<token>`) to edit or remove the post. Only a SHA-256 hash of the token is stored, so a lost link can't be recovered; the student just posts again.
- **Admin approval first.** New and edited posts wait in the admin portal's **Roommates** tab (the sidebar shows how many are waiting). Approved posts are visible for 30 days.
- **Numbers on tap.** Phone numbers never appear in the public listing; a student taps **Show WhatsApp** on an approved post to reveal it (each reveal is counted for admins).
- **Reports.** Anyone can report a post with a reason. Three reports hide it until an admin reviews it again; re-approving clears the count.
- **Limits.** A number can have at most two active posts.

Students can filter by campus, budget and who a post is open to. Homes with shared rooms link to roommate requests for the same campus.

## Listing Expiry

Confirmed payments set:

- `payments.expires_at`
- `properties.listing_expires_at`

The backend:

- hides expired listings from student APIs immediately
- auto-suspends expired listings on startup and every 6 hours by setting `is_active = false`

### Bringing an expired listing back

- **Landlord:** pays again from the listing page; the new period starts from today (or from the current expiry if it hasn't passed yet).
- **Admin, without a payment** (demo listings, complimentary time, corrections): in the admin portal, open **Properties**, filter by **Expired**, click **Reactivate**, choose 7 days to 12 months and add a note. On a live listing the same button says **Extend** and adds time after the current expiry. Every use is recorded in the admin logs with the admin, the period and the note.
- **Demo listings:** re-run the seed script; it recreates deleted demo listings and refreshes expired ones instead of skipping them:

```powershell
cd StudentNest
npm run seed:demo -- --days=30
```

`--days` accepts 1 to 90 (default 7). The script only runs against the project's Supabase database.

## Fast First Load

The API runs on Render's free plan, which sleeps after about 15 minutes without traffic; the next visitor then waits roughly 30–60 seconds while it starts. The web app softens this:

- **Saved homes on the device.** The home list and campuses are kept in the browser (public data only, up to 7 days old) and shown instantly on repeat visits, with "Checking for new homes…" while the fresh list loads. If the API can't be reached, the saved homes stay on screen with a Retry option.
- **Skeleton cards** instead of a spinner, and after 4 seconds a note explaining the server is waking up.

To stop the sleep itself, either move the API to an always-on paid plan, or have something request it regularly during the day, e.g. a free uptime monitor (such as UptimeRobot) checking `https://student-nest-api.onrender.com/api/properties/schools` every 10 minutes. Keep total awake time under Render's 750 free hours a month. Pinging the schools endpoint also keeps a free Supabase project from pausing for inactivity.

## Security

- **Sessions follow the account.** Every signed-in request reloads the account, so a deleted or suspended user, or an owner changed to manager, loses access immediately rather than when their 7-day token expires. The web app and admin portal both return to sign-in.
- **Password guessing.** Five wrong passwords for the same phone number within 15 minutes lock that account for 15 minutes, wherever the attempts come from.
- **Flood limits** (per visitor, per hour): 20 roommate posts, reviews or viewing requests; 10 scam or roommate reports; 60 contact reveals; 10 sign-ups; 30 login attempts per 15 minutes. Requests through the web app are counted per visitor using Vercel's `x-vercel-forwarded-for` header.
- **Passwords** must be 8–128 characters for landlords and admins, checked by the server.
- Landlords' email addresses are not included in public listing data; their phone number is, so students can contact them.

Scam reports never hide a listing automatically (see Scam Reporting): an admin decides, so made-up phone numbers can't be used to take down a competitor.

## Useful Checks

Web checks:

```powershell
cd web-app
npm run build
npm test
npm run test:e2e
```

Browser checks use installed Google Chrome and test fixtures; they do not mutate the live API.

Backend regression checks:

```powershell
cd StudentNest
npm ci
npm test
```

These use a database double and never touch real data.

`node_modules/` is not committed; Render installs dependencies during its build. On startup the backend runs idempotent schema migrations (`src/services/schemaService.js`) before accepting requests, and refuses to start without `JWT_SECRET`.

## More Documentation

- [Web Admin Guide](docs/WEB_ADMIN.md)
