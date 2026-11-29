# HomeBite v2 — Cloud MySQL ও Backend Deploy (বাংলা)

এই প্রজেক্টে Express + MySQL 8 backend আগে থেকেই আছে। নিচের ধাপগুলোতে Railway-তে MySQL ও API deploy করার উদাহরণ দেওয়া হলো; অন্য managed MySQL/Node host-এও একই environment variable ব্যবহার করা যাবে।

## ১) Cloud MySQL তৈরি
1. Railway-তে একটি Project তৈরি করে **MySQL** service যোগ করুন।
2. MySQL service-এর Variables/Connect অংশ থেকে host, port, database, username ও password নিন। একই Railway project-এ backend থাকলে provider-এর private/internal host ব্যবহার করুন।
3. এগুলো backend service-এর variables-এ বসান: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`। Password কখনো frontend code, Git repository বা chat-এ দেবেন না।
4. Provider TLS বাধ্যতামূলক করলে `DB_SSL=true` দিন; অন্যথায় `false` রাখুন। Certificate verification ডিফল্টভাবে চালু থাকে।

## ২) Backend deploy
1. GitHub-এ `homebite-frontend` repository push করুন; `backend/`-কে Railway service-এর Root Directory হিসেবে সেট করুন।
2. Runtime Node.js 20+; Build command `npm install`, Start command `npm start`।
3. `.env.example` দেখে backend service-এর Variables-এ সব প্রয়োজনীয় মান দিন: `NODE_ENV=production`, `PORT` (host-এর দেওয়া port), `CLIENT_ORIGINS` (frontend-এর exact HTTPS origin), DB variables, `JWT_SECRET` (কমপক্ষে ৩২ random characters), `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PHONE`, `ADMIN_PASSWORD`। প্রয়োজনে wallet নম্বর ও business rules দিন।
4. `JWT_SECRET` এবং `ADMIN_PASSWORD` শক্তিশালী ও আলাদা রাখুন। Production-এ `db:seed-dev` চালাবেন না।

## ৩) Schema ও প্রথম Admin
Backend service-এ একবার shell/console খুলে:
```bash
npm run db:init
npm run db:seed
```
`db:init` schema তৈরি করে; `db:seed` প্রথম admin ও food categories যোগ করে। Managed DB-তে CREATE DATABASE permission না থাকলেও আগে থেকে তৈরি database-এ schema apply করার চেষ্টা করে। Deploy console না থাকলে একই environment variables-সহ trusted local terminal থেকে command চালানো যায়।

## ৪) Frontend API URL
`assets/js/services/api-config.js`-এ `API_BASE_URL`-কে deployed backend origin দিয়ে বদলান (শুধু origin, `/api` যোগ করবেন না), যেমন:
```js
export const API_BASE_URL = "https://YOUR-BACKEND-DOMAIN";
```
তারপর frontend static hosting-এ deploy করুন। Backend-এর `CLIENT_ORIGINS`-এ frontend-এর exact HTTPS origin দিন; domain বদলালে variable update করে redeploy করুন।

## ৫) যাচাই
Browser-এ `https://YOUR-BACKEND-DOMAIN/api/health` খুলুন। `{"status":"ok","service":"HomeBite API"}` এলে API ও database query সফল। এরপর frontend-এ registration/login এবং buyer/seller/admin flow পরীক্ষা করুন।

## নিরাপত্তা
- `.env` কখনো commit করবেন না; hosting-এর secret/environment variables ব্যবহার করুন।
- Database public access বন্ধ রেখে সম্ভব হলে private network ব্যবহার করুন; public access লাগলে IP allowlist করুন।
- Production data-এর automated backup/restore test চালু করুন।
- Admin password ও DB password আলাদা রাখুন; credentials প্রকাশিত হলে rotate করুন।
- `DB_SSL=true` কেবল provider TLS চাইলে ব্যবহার করুন; certificate verification বন্ধ করবেন না।

## বর্তমান payment সীমাবদ্ধতা
bKash/Nagad/Rocket wallet payment এখন manual verification; automatic payment gateway এই build-এ নেই।
