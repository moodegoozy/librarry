# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Jabori Electronics (جبوري للإلكترونيات) — an Arabic-first RTL e-commerce platform built with React 19 + TypeScript + Firebase, supporting multiple dropshipping suppliers (CJ Dropshipping, Yakkyofy) and payment gateways (PayPal, Tabby, Tamara, Tap). Also exposes a WooCommerce-compatible REST API (`/wp-json/**`) used by the "m5azn" integration.

## Commands

### Frontend
```bash
npm run dev        # Start Vite dev server with HMR
npm run build      # tsc -b && vite build (output: dist/)
npm run lint       # ESLint check
npm run preview    # Preview production build locally
```
There is no test suite/runner configured in this repo.

### Backend (Cloud Functions)
```bash
cd functions
npm run build        # Compile TypeScript → lib/
npm run build:watch  # Watch mode
npm run serve        # Build + start Firebase emulator (functions only)
npm run shell         # Build + firebase functions:shell
npm run deploy        # Deploy Cloud Functions only
npm run logs           # Stream Cloud Function logs
```
Functions run on Node 22 (`functions/package.json` engines, `firebase.json` runtime `nodejs22`).

### Firebase Deployment
```bash
firebase deploy --only hosting    # Deploy frontend
firebase deploy --only functions  # Deploy Cloud Functions
```

## Architecture

The app is split into two halves sharing a single React SPA:

**Customer store** — routes `/`, `/products`, `/product/:id`, `/cart`, `/contact`, `/about`, and legal pages (`/privacy`, `/shipping`, `/returns`, `/faq`). Wrapped in a local `StoreLayout` component (Header + Footer + `CartToast`) defined in `src/App.tsx`. Note: `/checkout`, `/account`, and `/wishlist` (also routed to the `Account` page) render **without** `StoreLayout` — no Header/Footer.

**Admin dashboard** — routes `/dashboard/*`. Protected by `user?.role === 'admin'` check with redirect to `/login`. Uses `DashboardLayout` (sidebar + outlet). Contains pages for products, categories, orders, customers, analytics, settings, messages, and per-supplier panels (CJ, Yakkyofy, m5azn/WooCommerce).

All routes below the top-level layouts are lazy-loaded via a `lazyWithRetry` wrapper (`src/App.tsx`) that force-reloads the page once if a chunk import fails (stale-deploy chunk mismatch), tracking retry state in `sessionStorage`.

### State & Data Flow

- **Zustand** (`src/store/useStore.ts`) — single store for cart, cart toast, wishlist, user, products, categories, and UI state. Uses the `persist` middleware but only `cart` and `wishlist` are persisted to `localStorage` (via `partialize`) — `user`, `products`, and `categories` are session-only/Firestore-driven.
- **Firestore** — source of truth for all persistent data. Real-time subscriptions use the pattern: `useEffect(() => { const unsub = subscribeTo...(data => setState(data)); return () => unsub(); }, [])`. Products and categories are subscribed centrally in `App.tsx` on mount.
- **Firebase Auth** — email/password + Google OAuth. User role (`customer` | `admin`) is stored as a field in Firestore, not in Auth claims. On sign-in, `App.tsx` fetches (or lazily creates) the matching Firestore user doc.

### Services (`src/services/`)

Each file wraps a single external integration:
- `firestore.ts` — all Firestore CRUD (products, orders, users, categories)
- `storage.ts` — Firebase Storage uploads
- `paypal.ts`, `tabby.ts`, `tamara.ts`, `tap.ts` — payment gateway clients (call the matching Cloud Functions)
- `cjDropshipping.ts`, `yakkyofy.ts` — dropshipping supplier API clients
- `m5azn.ts` — client for the WooCommerce-compatible key management functions (`wooGenerateKeys`/`wooGetKeysStatus`/`wooSetEnabled`)
- `translate.ts` — client for the Claude-powered product translation functions
- `apiIntegration.ts` — generic external product-feed integration helpers (custom/FakeStore-style providers, sync to Firestore)
- `productScraper.ts` / `scraperService.ts` — Amazon and external product scraping

### Cloud Functions (`functions/src/index.ts`)

All function entry points live in one large file. Supporting API clients are in sibling files (`cjClient.ts`, `paypalClient.ts`, `tabbyClient.ts`, `tamaraClient.ts`, `tapClient.ts`, `yakkyofyClient.ts`, `translateClient.ts`, `wooCommerceApi.ts`, `emailService.ts`, `amazonScraper.ts`). Key function groups:
- **Payments**: `paypalCreateOrder/CaptureOrder/GetOrderStatus`; `tabbyCreateCheckout/CapturePayment/GetPaymentStatus` (+ settings/test functions); `tamaraCreateCheckout/GetPaymentStatus/AuthorizeOrder` (+ settings/test functions); `tapCreateCharge/GetChargeStatus/Webhook` (+ settings/test functions)
- **CJ Dropshipping**: search, product detail/variants/inventory/categories, freight calc, order create/confirm/pay/list/track, balance, `cjSyncOrderStatuses`, `cjImageProxy` (CORS proxy, `onRequest`)
- **Yakkyofy**: mirrors the CJ function surface (search, product detail/variants/categories, order create/get/list/tracking, balance, sync)
- **AI Translation** (`translateClient.ts`): translates CJ product names/descriptions from English to Arabic via the Anthropic API (Claude). API key is read from Firestore (`settings/ai`) or `ANTHROPIC_API_KEY` env var, configured from the dashboard Settings page.
- **WooCommerce compatibility**: `wcApi` HTTP function serves `/wp-json/**` routes (rewritten in `firebase.json`); `wooGenerateKeys`/`wooGetKeysStatus`/`wooSetEnabled` manage REST API credentials for the m5azn integration
- **Triggers**: `onOrderCreated` auto-forwards orders to CJ when `autoForwardOrders: true` in settings; `onOrderUpdated` reacts to order status changes
- **Email**: `sendOrderConfirmationEmail`, `sendOrderStatusUpdateEmail` via Nodemailer

### Routing & Code Splitting

`src/App.tsx` defines all routes. Pages are lazy-loaded using the `lazyWithRetry` wrapper described above. Firebase project is `jabouri-digital-library` (`.firebaserc`).

## Key Conventions

- **All user-facing text is in Arabic.** Products always have both `name` (Arabic) and `nameEn` (English) fields; source code comments are frequently in Arabic too.
- **Currency**: SAR displayed with `Intl.NumberFormat('ar-SA')`. PayPal processes in USD at a 0.27 conversion rate.
- **RTL**: Enforced globally via CSS. Font is Tajawal (Google Fonts).
- **Admin check**: `user?.role === 'admin'` or `useStore().isAdmin()`.
- **Image uploads**: Firebase Storage. CJ product images are proxied via the `cjImageProxy` Cloud Function to avoid CORS.
- **PayPal is in live mode** — not sandbox.

## Data Models (Key Fields)

**Product**: `name` (ar), `nameEn`, `price`, `oldPrice`, `category`, `subcategory`, `images[]`, `stock`, `hasVariants`, `variants[]`. CJ products additionally carry `isCJProduct`, `cjProductId`, `cjSku`, `cjSourcePrice`.

**Order**: `status` (pending → processing → shipped → delivered → cancelled), `paymentStatus` (pending → paid), `paypalOrderId`, `paypalCaptureId`. CJ orders add `isCJOrder`, `cjOrderId`, `cjOrderNum`, `trackingNumber`.

**Category**: `name` (ar), `nameEn`, `icon` (Lucide icon name), `subcategories[]`, `order` (sort index).

## Environment

Copy `.env.example` to `.env` and fill in Firebase config keys + PayPal client ID before running locally. Firebase emulator (`npm run serve` in `functions/`) is used for local function development. Other provider credentials (Tabby, Tamara, Tap, CJ, Yakkyofy, Anthropic) are configured at runtime from the dashboard Settings pages and stored in Firestore rather than as build-time env vars.
