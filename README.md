# HomeBite

Homemade food marketplace: buyers, home kitchens (sellers), delivery riders and admins.
Vanilla-JS (ES modules) frontend + Node/Express + MySQL backend. **There is no demo data in the UI: every screen reads from the database through the API.**

## What's in this version
- **Location first:** on the first visit the site asks for the buyer's location (GPS or pick an area). Kitchens are then listed nearest-first with distance, estimated time and whether they deliver to that address.
- **Validated sign-up / sign-in:** inline field errors, Bangladeshi mobile format, password strength meter + rules, confirm password, role-specific fields. The same rules run on the server.
- **Four working dashboards** (buyer, seller, rider, admin), all backed by the API with role checks on the server.
- **Database-ready:** `backend/database/schema.sql`, `npm run db:init`, `npm run db:seed`.

## Run locally
1. Backend: see `backend/README.md` (MySQL 8 + Node 20).
2. Frontend: serve this folder over HTTP (VS Code Live Server on port 5500 works; `file://` won't load modules).
3. `assets/js/services/api-config.js` -> set `API_BASE_URL` (default `http://localhost:3000`).
4. Browser geolocation needs **https** (or `localhost`).

## Roles & pages
| Role | Pages |
|---|---|
| Public / Buyer | landing, explore kitchens (public), kitchen menu (public), cart (public), checkout, orders, live tracking, notifications, reviews, profile |
| Seller | dashboard, orders + order details, foods, availability, kitchen settings (GPS location), sales reports, notifications, profile |
| Rider | dashboard (online toggle), requests, active delivery (+ live location), history, notifications, profile |
| Admin | dashboard, users, seller verification, store approvals, foods, orders, deliveries, payments, complaints, reviews, reports, notifications, profile |

## Structure
```text
assets/js/
  app.js               boot, route guards, event delegation
  lib/                 html (auto-escaping templates), validators, forms, format
  services/            api-client, session, location, cart
  components/          navigation, location-gate (modal)
  pages/               landing, auth, buyer, seller, delivery, admin, common, shell, ui, cards
  core/ models/        Entity, User (role subclasses), CustomerOrder (state machine)
backend/               Express API + MySQL schema
```
Business rules enforced server-side: one kitchen per order, prices re-read from the DB, delivery radius, HOME_DELIVERY-only rider assignment, order state machine per role, seller must be verified before a kitchen can be approved.

## Before you go live (not included)
- Real payment gateway. Today wallet payments are **manual**: the buyer sends money to your merchant number (`BKASH_NUMBER` etc.) and enters the transaction ID; an admin marks it paid. Card payments are not offered.
- Terms of use / privacy policy text (sign-up only has a confirmation checkbox).
- SMS/email, image upload, backups, monitoring, automated tests, HTTPS.
- Run `npm install` and test against your own MySQL (this build was verified with syntax checks, unit tests of the pure logic and UI render tests, but not against a live database).
