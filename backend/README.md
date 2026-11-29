# HomeBite API

Express + MySQL 8. Node 20+.

## Setup
1. `npm install`
2. `cp .env.example .env` and fill in DB credentials, a random `JWT_SECRET` (32+ chars), admin e-mail/password (strong: 8+ chars, upper, lower, digit), `CLIENT_ORIGINS`, and wallet numbers.
3. `npm run db:init`  creates the tables (and the database if your user may).
4. `npm run db:seed`  creates the admin account and the food categories. **No fake kitchens or users.**
5. `npm run dev`  health check: `GET /api/health`.
6. Optional, development only: `npm run db:seed-dev` inserts 4 clearly labelled "Test Kitchen" records around Dhaka so you can try the nearby search. Refuses to run when `NODE_ENV=production`; delete those rows before launch.

## Going live
Managed MySQL 8 + a Node host (Render, Railway, Fly.io, VPS). Set the `.env` values as host secrets, run `db:init` and `db:seed` once, use HTTPS, and set `CLIENT_ORIGINS` to the exact frontend origin. Set the frontend `API_BASE_URL` to the API origin.

## Typical flow
Seller registers -> admin verifies the seller -> seller saves kitchen (with GPS) and dishes -> admin approves kitchen -> buyers nearby see it -> order -> seller accepts/prepares/marks ready -> rider accepts, picks up, delivers (pickup orders: seller marks collected).

## Endpoints (all under /api)
- Public: `GET /config /categories /areas /public/stats /stores/nearby?lat&lng&radius_km&q /stores /stores/:id`
- Auth: `POST /auth/register /auth/login /auth/change-password`, `GET /auth/me`, `PATCH /auth/profile`
- Any user: `GET /dashboard /notifications /notifications/unread-count`, `POST /notifications/read-all /complaints`
- Buyer: `POST /orders /orders/coupon/check /orders/:id/cancel /reviews`, `GET /orders /orders/:id /reviews/mine`
- Seller: `GET|PUT /seller/store`, `GET|POST /seller/foods`, `PUT|DELETE /seller/foods/:id`, `PATCH /seller/foods/:id/availability`, `PATCH /seller/store/open`, `POST /orders/:id/status`, `GET /seller/reports`
- Rider: `PATCH /delivery/availability`, `GET /delivery/requests`, `POST /delivery/requests/:id/accept`, `GET /delivery/mine`, `POST /delivery/:id/pickup|deliver|location`
- Admin: `/admin/users /sellers /stores /foods /orders /deliveries /payments /complaints /reviews /reports` (list + PATCH actions)

Coupons live in the `coupons` table (no defaults are created); insert rows manually or add an admin screen later.
Validation errors return `422 { error, fields: { field: message } }`.
