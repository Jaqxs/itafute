# ITAFUTE — Intelligent Shopping & Product Discovery Platform

**Tagline:** Your Personal Shopping Assistant — *See it. Find it. Compare it. Get it.*  
**Initial Market:** Dar es Salaam, Tanzania (`TZS`, Swahili `sw` & English `en`)

## Monorepo Structure

- `packages/shared` — Shared TypeScript types, brand tokens (`#5B21B6`), Swahili/English i18n strings, and Phase 2 Payment Adapter interface.
- `apps/api` — Central API-first backend (`/api/v1/*`), PostgreSQL + PostGIS schema (`db/schema.sql`), ITAFUTE HII query parser, Visual Search matcher, Customer Requests & Offers, Seller IG Draft Queue, and Admin RBAC/Audit logs.
- `apps/mobile` — React Native (**Expo**) Customer Mobile App (Home, ITAFUTE HII, Image Search, Price Comparison, Customer Requests).
- `apps/web` — **Next.js** web application housing both the **Business / Seller Portal** (`/seller`) and **ITAFUTE Admin Dashboard** (`/admin`).

## Quick Start

1. Run the API & test suite (zero external dependencies required for core API tests on Node 24+):
   ```bash
   npm run test:api
   npm run dev:api
   ```
2. Install web & mobile dependencies when ready to run UI servers:
   ```bash
   npm install
   npm run dev:web
   npm run dev:mobile
   ```
