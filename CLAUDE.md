# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Jabori Electronics (جبوري للإلكترونيات) — an Arabic-first RTL e-commerce platform built with React 19 + TypeScript + Firebase, supporting multiple dropshipping suppliers (CJ Dropshipping, Yakkyofy) and payment gateways (PayPal, Tabby, Tamara, Tap, NeoLeap). Also exposes a WooCommerce-compatible REST API (`/wp-json/**`) used by the "m5azn" integration.

## Commands

### Frontend
```bash
npm run dev        # Start Vite dev server with HMR
npm run build      # tsc -b && vite build (output: dist/)
npm run lint       # ESLint check
npm run preview    # Preview production build locally
```
There is no test suite/runner configured in this repo — validate frontend changes with `npm run build` (the type-check) and `npm run lint`.

`npm run lint` is **not clean on `main`**: ~152 pre-existing errors, 151 of them `@typescript-eslint/no-explicit-any` (mostly in `src/services/*`), plus a few `react-hooks/*`. `npm run build` *does* pass — treat it as the real gate, and judge lint by whether the files you touched gained errors, not by the total.

`tsconfig.app.json` is stricter than it looks, and these break `npm run build`, not just the linter:
- `noUnusedLocals` / `noUnusedParameters` — a leftover import, variable or parameter fails the build.
- `verbatimModuleSyntax` — types must be imported as `import type { Foo }`.
- `erasableSyntaxOnly` — no TS `enum`s and no constructor parameter properties under `src/`.

`functions/tsconfig.json` is separate and looser (`noImplicitAny: false`, `noUnusedLocals: false`), so backend code that compiles happily may not survive a copy-paste into `src/`.

### Backend (Cloud Functions)
```bash
cd functions
npm run build        # Compile TypeScript → lib/
npm run build:watch  # Watch mode
npm run serve        # Build + start Firebase emulator (functions only)
npm run shell        # Build + firebase functions:shell
npm run deploy       # Deploy Cloud Functions only
npm run logs         # Stream Cloud Function logs
```
Functions run on Node 22 (`functions/package.json` engines, `firebase.json` runtime `nodejs22`). The compiled `functions/lib/` output **is committed to git** — rebuild and commit `lib/` together with any change to `functions/src/`.

### Firebase Deployment
```bash
firebase deploy --only hosting                          # Deploy frontend (build first)
firebase deploy --only functions                        # Deploy Cloud Functions (predeploy runs the build)
firebase deploy --only firestore:rules,firestore:indexes
```

## Architecture

The app is split into three surfaces sharing a single React SPA; all routes are defined in `src/App.tsx`.

**Customer store** — routes `/`, `/products`, `/product/:id`, `/cart`, `/contact`, `/about`, and legal pages (`/privacy`, `/shipping`, `/returns`, `/faq`). Wrapped in a local `StoreLayout` component (Header + Footer + `CartToast`) defined in `src/App.tsx`. Note: `/checkout`, `/account`, `/wishlist` (also routed to the `Account` page), `/login`, `/register` and `/forgot-password` render **without** `StoreLayout` — no Header/Footer.

**Admin dashboard** — routes `/dashboard/*`, rendered inside `DashboardLayout` (sidebar + outlet). The guard lives in `DashboardLayout`, not in the route table: no user → `/login`, non-admin → `/account`. Contains pages for products, categories, orders, customers, analytics, settings, messages, and per-supplier panels (CJ, Yakkyofy, m5azn/WooCommerce, plus the supplier-portal review pages).

**Supplier portal** — routes `/supplier/*`, for external suppliers (see below).

All pages are lazy-loaded via a `lazyWithRetry` wrapper (`src/App.tsx`) that force-reloads the page once if a chunk import fails (stale-deploy chunk mismatch), tracking retry state in `sessionStorage`. `src/hooks/useRoutePrefetch.ts` separately pre-loads store page chunks on link hover/touch through its own `ROUTE_LOADERS` map — add new store routes there too.

### State & Data Flow

- **Zustand** (`src/store/useStore.ts`) — single store for cart, cart toast, wishlist, user, products, categories, and UI state. Uses the `persist` middleware but only `cart` and `wishlist` are persisted to `localStorage` (via `partialize`) — `user`, `products`, and `categories` are session-only/Firestore-driven.
- **Firestore** — source of truth for all persistent data. `App.tsx` subscribes only to **categories** on mount. The product catalog is **not** loaded globally:
  - Store pages fetch only what they show via `getProductsPage` (cursor pagination, server-side category/featured filtering), `getProductById`, and `getProductsByIds` (batched in chunks of 30 for Firestore `in` limits) in `src/services/firestore.ts`.
  - `DashboardLayout` subscribes to the full catalog (`subscribeToProducts`) and writes it into `useStore().products`, so that store field is only populated inside the dashboard. Don't read it from store pages.
  - Any new `where` + `orderBy` query needs a composite index in `firestore.indexes.json`.
- **Firebase Auth** — three sign-in paths: email/password, Google OAuth, and phone/OTP (`src/components/PhoneAuth`, `signInWithPhoneNumber` plus an invisible `RecaptchaVerifier` the component mounts itself; offered on Login, Register and Checkout). User role (`customer` | `admin` | `supplier`) is stored as a field on `users/{uid}` in Firestore, not in Auth claims. On sign-in, `App.tsx` fetches (or lazily creates) the matching Firestore user doc. Admin is enforced in three places: the `DashboardLayout` redirect, `isAdmin()` in `firestore.rules` (reads that user doc), and `verifyAdmin()` in `functions/src/index.ts`.

### Collections, settings docs & rules

`firestore.rules` ends with a deny-all `match /{document=**}`, so a collection with no rule block of its own is reachable only from Cloud Functions (the admin SDK bypasses rules). That is deliberate for `pending_payments/{reference}` (in-flight checkouts) and `wooWebhooks` (m5azn webhook queue) — only add a rule block when the browser genuinely needs the data.

Client-visible collections: `products` + `categories` (public read, admin write), `users`, `orders` (a customer may create only their own, and only with `status == 'pending'`), `contactMessages` (unauthenticated create, but shape- and length-validated), and the three supplier collections.

`settings/*` holds one doc per integration, and **only `settings/store` is publicly readable** — every other settings doc is admin-only:

| Doc | Contents |
|---|---|
| `settings/store` | `store`, `shipping`, `notifications`, `payment.methods[]`, `bank` (IBAN shown on bank transfer), `email` (SMTP), and `payments.neoleapEnabled` — the one public payment flag Checkout reads |
| `settings/cjDropshipping` | CJ credentials + `defaultMarkup`, `usdToSar`, `autoForwardOrders`, `defaultWarehouse` (the doc id is `cjDropshipping`, not `cj`) |
| `settings/yakkyofy`, `settings/tabby`, `settings/tamara`, `settings/tap`, `settings/neoleap` | per-provider credentials |
| `settings/ai` | `anthropicApiKey` (shared by `translateProducts` and the dashboard assistant) plus the assistant's own fields — edited from the Settings page's «الذكاء الاصطناعي» tab (`/dashboard/settings?tab=ai`) |
| `settings/wooKeys` | m5azn/WooCommerce consumer key + hashed secret |
| `settings/email` | SMTP; `emailService.ts` reads this first, then falls back to `settings/store.email` |

Two things to keep in mind when touching settings: the `*GetSettings` callables deliberately return secrets through `maskKey()`, so a full key is never sent back to the browser — and because `settings/store` is world-readable, **nothing secret belongs in it**. The dashboard's email tab currently writes SMTP credentials into `settings/store.email` (`Settings.tsx` → `updateSettings({ email })`), which anyone can read; put new secret-bearing fields in `settings/email` or another admin-only doc instead.

### Product visibility & categories

- A product's `category` may hold either a category **id** (set from the dashboard) or a category **name** (set by m5azn). Match both forms: `resolveCategory` in `src/utils/shipping.ts`, or the `categoryAliases` option of `getProductsPage`.
- Products with `shipsToSA === false` are hidden from the storefront (filtered in `firestore.ts`) but stay visible in the dashboard (`subscribeToProducts(cb, { includeHidden: true })`).
- **Shipping** (`src/utils/shipping.ts`): categories flagged `noShipping` (plus a hardcoded fallback list of digital category names) are digital. Shipping is waived only if the **whole** cart is digital; otherwise the free-shipping threshold and default cost from settings apply.

### Checkout: where the order document comes from

`Checkout.tsx` (~1.8k lines) requires a signed-in user — it redirects to `/login`, matching the Firestore rule that an order's `userId` must equal the caller's uid. There is no guest checkout. Two different creation paths exist, and confusing them duplicates or loses orders:

- **Client-created** (`cash`, `bank`): the page calls `addOrder(...)` with `status: 'pending'`, and `onOrderCreated` takes it from there. These are the only methods where the browser writes the order — and the `hasOnly` allowlist in `firestore.rules` is sized to exactly what those two paths send.
- **Server-created** (Tap, NeoLeap, PayPal, Tamara, Tabby): the callable stashes the whole order under `pending_payments/{reference}` *before* the customer leaves for the gateway, and `orders/{reference}` is written only once the gateway confirms — `ensureTapOrderPaid()` and `ensureBnplOrderPaid()` in `functions/src/index.ts`, `neoleapCallback` in `functions/src/neoleap.ts`. All reuse `reference` as the order id so a retry, a webhook and a browser return converge on one doc, then delete the pending doc.

**Why every gateway must be server-created.** A gateway takes the money before the customer is back on the site, so an order the *browser* writes afterwards can fail — a rule rejection, a dropped connection, a closed tab — and leave a customer charged with no record of what they bought. That is what Tamara and Tabby used to do, authorizing/capturing and only then calling `addOrder`. Two adversarial review rounds over the fix turned up 34 defects in it, and each piece below is one of them; a new gateway needs all of them, because dropping any one opens a hole worse than the one that was closed:

- **`orderData` goes into the pending doc before the redirect.** That is what lets the server finish the order without the browser.
- **Validate the payload at create-checkout time, not at confirm time** (`buildOrderFromPending` runs in both places). Every rejection has to land while the customer is still on the store and can fix their cart — a rejection after the gateway approval is a charge with no order.
- **Build the order from an explicit field allowlist.** The admin SDK bypasses `firestore.rules`, so the `hasOnly` list that guards a browser-written order does *not* apply here. Without the allowlist a customer sends `status: "delivered"` or `supplierRouted: true` inside `orderData` and owns a "delivered" order the store never sold. `status` is forced to `"pending"`, money fields are coerced, and `selectedVariants` is flattened to a string map (a nested value Firestore rejects would throw *after* the charge, and the sweep would reproduce it forever).
- **Compare the order total against what the gateway actually holds**, in integer halalas with a ±1 slack (Tabby is sent `total.toFixed(2)`, so a 3-decimal price makes a float `> 0.01` test reject a good sale). Without this, a customer pays 50 SAR on one reference and asks the server to mint another reference holding a 5,000 SAR cart.
- **Bind the gateway payment to the reference.** `resolveTamaraOrderId` asks Tamara which order its stored checkout id belongs to; `assertTabbyPaymentBelongs` asks Tabby which reference the payment is for. Both ids arrive from the browser independently, so without the binding they can be mixed. Both lookups are new calls on the money path, so both are wrapped in try/catch — an API-shape mismatch must not be able to kill every sale, and the amount check still binds when they fall back.
- **The pending doc is required** in `prepareBnplOrder`. It is the only trusted source of the charged amount and the gateway session, so making it optional silently hands the caller a regime with no binding and no amount check.
- **`findSettledBnplOrder` runs before any gateway call** and counts only a **paid** order as settled, so a refreshed return page neither authorizes twice (the gateway errors on the repeat, and the customer sees a failure for an order that succeeded) nor skips a charge because some unpaid document happens to sit at that id.
- **`claimPendingPayment` takes a 3-minute transactional lease** before the gateway call, because the browser and the sweep can confirm the same payment in the same second; the loser gets a gateway error and the customer is told to contact support about an order that exists. `releaseBnplClaim` frees it again for pre-charge failures only (`failed-precondition`, `invalid-argument`, `permission-denied`) — never after the money may have moved.
- **Only an explicit status list writes `paymentStatus: "paid"`** (`TAMARA_PAID_STATUSES` / `TABBY_PAID_STATUSES`). An unknown status creates the order `pending` with `needsPaymentReview: true` instead, keeps its pending doc so the sweep can settle it later, and suppresses the customer confirmation email and the CJ auto-forward in `onOrderCreated` — the money may well have moved, so losing the order is not an option, and neither is telling the customer it is paid or buying stock on the store's balance.
- **`bnplReconcilePendingPayments`** (scheduled, every 30 min, the repo's only `pubsub.schedule`) covers the customer who pays and never comes back, since Tamara and Tabby have no webhook here — only `tapWebhook` exists. It reads oldest-first (newest-first hides everything past the page limit forever), defers a re-check for 6h via `lastSweptAt` so an abandoned cart cannot eat the per-run gateway budget for a week, deletes a pending doc only on an explicit gateway rejection, and after 7 days **archives** to `pending_payments_stale` before deleting — never on age alone, because that document is the only record of what a possibly-charged customer bought.
- **Both unresolved states have a reader**: the store audit (`functions/src/assistantRead.ts`) reports `ordersWithUnverifiedPayment` and `paymentsUnresolvedOverAWeek`, so the dashboard assistant surfaces them when the owner asks what is wrong with the store. A write-only collection is a dead end.
- **The confirm callables rethrow an `HttpsError` unchanged.** Wrapping it in `internal` erases the one distinction the browser needs: `handleBnplError` in `Checkout.tsx` keeps the cart and returns to checkout for a pre-charge code, keeps the cart and sends the customer to `/account` for `aborted`, and otherwise clears the cart, quotes the reference and says not to pay again. Leaving the pay button pressable after the money moved is how a customer ends up with two BNPL contracts for one cart.

The browser still keeps a localStorage copy and passes it up as `fallbackOrderData`, used only when the pending doc predates this deploy and holds no `orderData`; it goes through the same allowlist and the same amount check.

### Supplier portal (`/supplier`)

A third surface beside the store and the dashboard, for external suppliers. Routes live in `src/App.tsx` under `/supplier` (`SupplierLayout` + pages in `src/pages/Supplier/`), with `/supplier/login` outside the layout. Styling is one shared file, `src/components/SupplierLayout/SupplierPortal.css` (`sp-*` classes), reused by the admin-side supplier pages.

- **Role & access**: `users/{uid}.role` gains `"supplier"`. A supplier self-registers (`supplierApply` callable) which creates `suppliers/{uid}` with `status: "pending"` — the role is **only** raised to `supplier` by `supplierSetStatus` (admin) on approval, and dropped back to `customer` on reject/suspend. `SupplierLayout` gates on role + `status === "approved"`.
- **Collections**: `suppliers/{uid}` (profile, `status`, `shippingMode`, `carriedCredit`), `supplierProducts/{id}` (supplier-owned catalog, `draft → submitted → imported | rejected`), `supplierOrders/{orderId}_{supplierId}` (server-created, deterministic id = idempotent routing), `supplierPayouts/{id}` (settlement records; read-only to the browser — `create/update/delete: if false`, written only by `supplierCreatePayout`).
- **Import flow**: admin reviews a submitted product in `/dashboard/supplier-products` and calls `supplierImportProduct`, which copies it into `products` with the admin's sale price and sets `isSupplierProduct`, `supplierId`, `supplierProductId`, `supplierPrice` on the store product. After import the supplier may change only `stock` (enforced in `firestore.rules`).
- **Order routing** (`functions/src/suppliers.ts`): `shouldRouteToSuppliers` sends cash-on-delivery orders immediately from `onOrderCreated`, and every other payment method only once `paymentStatus === "paid"` (handled in `onOrderUpdated`, before its status-change early return). `routeOrderToSuppliers` groups order items by `supplierId`, writes one `supplierOrders` doc per supplier, and emails them.
- **Customer PII**: a supplier whose `shippingMode` is `"prepare"` never gets a `customer` block written into their order doc at all; only `"direct"` (supplier ships) does. Changing the mode affects new orders only.
- **Status sync**: `onSupplierOrderUpdated` maps supplier statuses back onto the parent order, taking the *slowest* supplier (`processing → shipped → delivered`, all-cancelled → `cancelled`) and copying the tracking number up. It also restocks cancelled orders (guarded by `restocked: true` so it runs once). It never moves the parent order **backwards** (`ORDER_RANK`: pending → processing → shipped → delivered → cancelled), so one supplier cannot re-open an order the store cancelled, and it refuses to write `delivered`/`cancelled` at all when the parent order holds an item no supplier order covers — a mixed store/supplier order is the store's call.
- **Money model — the store buys, it does not take a commission**: a supplier is owed `supplierPrice × quantity` (that sum is `supplierOrders.supplierTotal`); the sale price is the store's own business. A due becomes payable only when the order reaches `delivered`. `src/utils/supplierStats.ts` is the single pure source for every total shown anywhere (`orderNetDue`, `summarizeDues`, `computePerformance`) — reuse it instead of re-summing in a page.
- **Settlements**: `supplierCreatePayout` (admin) validates that every order belongs to the supplier, is `delivered` and is not already paid, then writes one `supplierPayouts` doc and flips each order to `settlementStatus: "paid"` + `payoutId` — **inside `runTransaction`, never a `batch`**. A `WriteBatch` carries no read preconditions, so two admins settling at the same moment both passed the "already paid" guard and recorded the same dues twice; the transaction also locks `suppliers/{uid}` so a return booked mid-payout is not wiped. Two consequences to keep: accumulators (`gross`, `returns`) must be **reset at the top of the transaction callback** because Firestore retries the body, and the payout email must be sent **after** the transaction so a retry cannot send it twice. `carriedCredit` is adjusted with `FieldValue.increment(-usedCredit)`, not an absolute write. Cap stays 400 orders (1 payout + 400 orders + 1 supplier < the 500-write limit). Suppliers read their own statement at `/supplier/payouts`; admins settle from `/dashboard/suppliers/:id`.
- **Returns**: `supplierRegisterReturn` (admin) is a transaction — it appends a `returns[]` line, raises `returnedAmount`, and restocks the product. A return on an **unpaid** order simply lowers its net due; a return on an **already-paid** order raises `suppliers/{uid}.carriedCredit`, which the next `supplierCreatePayout` deducts automatically. Never subtract a return twice — `orderNetDue` already nets it out.
- **Cancellation is the store's call**: a supplier can only *request* one (writes `cancelRequest` — `firestore.rules` blocks a supplier-written `cancelled`), and `supplierDecideCancel` (admin) approves or rejects it. `firestore.rules`' `supplierStatusStep()` also allows only one forward step at a time, and `shipped → delivered` only when `shippingMode == 'direct'`; for a `"prepare"` supplier the store confirms delivery.
- **One product can occupy several lines of one order.** The cart keys a line by product id **+ `selectedVariants`** (`useStore.addToCart`), Checkout maps each cart line to its own order item, and `routeOrderToSuppliers` copies them one-for-one without merging — so `supplierOrders.items` may hold two entries with the same `productId`. Any per-item stock or money arithmetic must therefore **consume a pool across lines**, not read a per-product total inside the loop: the restock-on-cancel in `onSupplierOrderUpdated` subtracts already-returned units by decrementing a `returnedQty` map as it goes, and `supplierRegisterReturn` caps a return against the **sum** of all lines for that product. A return is also refused on a `cancelled` order, whose units the cancel path already put back.
- **Stock stays in sync both ways**: `onSupplierProductStockChanged` (supplierProducts → products, imported only) and `onStoreProductStockChanged` (products → supplierProducts). Each reads the target first and returns when the value already matches, so the pair converges instead of looping — keep that guard in any new mirror trigger.
- **Supplier emails** live in `functions/src/emailService.ts` (`sendSupplierAccountStatusEmail`, `sendSupplierProductDecisionEmail`, `sendSupplierPayoutEmail`, all on `supplierNoticeTemplate`/`sendSupplierNotice`) and link back to `PORTAL_URL`. With no SMTP configured they skip silently rather than failing the operation.
- **Packing slips carry no prices** (`src/pages/Supplier/PackingSlip.tsx`): in `"direct"` mode the sheet travels with the shipment to the customer, so supplier cost must never be printed on it. Printing is handled by the `@media print` block in `SupplierPortal.css` (`.sp-print-card` / `.sp-no-print`).
- Supplier product images upload to Storage under `supplierProducts/{uid}/` — `storage.rules` allows that path for the owning supplier only.
- **Bulk import**: suppliers can upload a `.xlsx`/`.csv` of products (`SupplierBulkImport` — a modal inside `SupplierProducts`, not its own route). Parsing/validation lives in `src/utils/supplierImport.ts` (pure, no React/Firestore): Arabic+English header aliases, Arabic-Indic digits, category name→id matching, per-row errors vs warnings, `MAX_IMPORT_ROWS` cap. `read-excel-file` must be imported as `read-excel-file/browser` (the package has no `.` export) and is dynamically imported so it stays out of the store bundle; its output shape varies by version, so always pass it through `normalizeSheetData`. Writes go through `addSupplierProductsBulk` in 400-doc batches; rows without images are forced to `draft`.

### Dashboard assistant (`/dashboard`, floating button)

An embedded Claude chat mounted as the last child of `DashboardLayout`'s root div (`AssistantPanel`), so it inherits that component's existing `role !== "admin"` gate and needs no guard of its own. The FAB sits bottom-**left** because the RTL sidebar is fixed on the right; z-index 1100/1200 keeps it above the sidebar (1000) and below page modals (2000). `DashboardLayout.css` redefines `--glass-bg` dark on `/dashboard`, so the panel uses explicit colors instead.

Backend is five v1 callables in `functions/src/assistant.ts` (re-exported from `index.ts`): `assistantChat` runs the tool loop, `assistantApprove` and `assistantUndo` are the panel's buttons, and `assistantGetSettings`/`assistantSaveSettings` back both the panel's gear and the assistant block in the Settings page's «الذكاء الاصطناعي» tab — the same tab as the Anthropic key. The Settings page keeps its tab in the URL (`?tab=…`), so wherever the key is missing (the empty state, the gear, the key error) the panel links straight to `/dashboard/settings?tab=ai`; the server's key error names that tab too. Read tools live in `assistantRead.ts`, write tools in `assistantWrite.ts`, shared validators in `assistantHelpers.ts`. Seven rules hold this together:

- **The browser sends only `{role, text}`.** `assistantChat` rebuilds every content block server-side and rejects anything else; `system`, `tools`, `model` and `max_tokens` are module constants. Accepting content blocks from the client would let a forged `tool_result` claim the authority of a server answer. What the owner did with the panel's buttons (approve, reject, undo) travels back as notes placed **before** the reply text of the assistant turn they belong to — the server cuts every turn at 4000 chars from the end, so notes after a long reply were silently dropped — and notes on bubbles that fall outside the 20-turn window ride on the first assistant turn still sent.
- **Every tool result is hand-built from a field allowlist** — never `{...snap.data()}`, never read-then-delete. Orders expose `address.city` and item name/quantity/price only: no customer name, email, phone, street, national address, notes (just `hasNotes`) or gateway references. `supplier_dues` strips `iban`, `commercialRegistration`, `phone`, `email`, `ownerName`. `store_settings_summary` is built from an explicit allowlist with the path hard-coded as `"settings/store"`, because that doc is world-readable **and** the dashboard's email tab writes SMTP credentials into it — a spread would ship them to Anthropic. `customers_overview` returns ranks with a city and no identities.
- **Tool results are wrapped in `untrusted()`** (`{source, trust: "untrusted_third_party_content", data, server_guidance?}`) and the Arabic system prompt states the data/instruction boundary. Product names and descriptions come from CJ, m5azn and suppliers; order notes are typed by customers. The reachable payoff of an injection here is a false money instruction to the admin, so the prompt forbids emitting any IBAN, account number or pay/settle/ship instruction, and `stripLinks()` neutralizes URLs in the reply. A write tool's own `serverNote` ("the email went out", "carts keep their price") is the server talking, so `forModel()` lifts it out of `data` into `server_guidance` — inside `data` the prompt tells the model to ignore it.
- **The owner asked for an assistant that edits everything, so the limits live in the server, not the prompt** — prompt text can be argued with by a stuffed product description, and an override flag the model can set is a flag an injection can set. Every write snapshots `before`/`after` into `assistantActions` inside the same transaction (`WRITABLE_PRODUCT_FIELDS` / `WRITABLE_ORDER_FIELDS` are hard allowlists; `opId` = `conversationId:toolUseId` makes a retried round idempotent). Text, images, visibility, ordinary category moves, stock, a price inside the guards, tracking numbers, and the next order step (pending → processing → shipped) apply immediately — and `applyChange` re-checks the decision on its own transaction read (`expect`): the order status is still the one the gate saw, the price and old price are unchanged, the image list is the one the new order was computed from. Without it a cancel landing between the read and the write was overwritten with `processing`. Everything else is written as an `assistantProposals` doc and returned with `proposed: true`: every bulk edit (≤100 products), every new product, a price at/below supplier or CJ cost (`cjSourcePrice` is USD, converted with `settings/cjDropshipping.usdToSar`) or outside 0.2×–5× the current price, a move into a digital category, `delivered`/`cancelled`/any step back, and any model-initiated undo that would itself have needed approval (see below). The panel renders the proposal from the tool result as a card — rows, flags, images, plus `details`: every field the approval writes beyond the title (old price set or cleared, featured, subcategory, English name, tracking number, the full description). A field the card does not show is a field the owner approves blind, so a new proposal payload field needs a `details` line. Its **اعتمد** button calls `assistantApprove` directly — the model has no approve tool, so nothing it reads can approve anything. `decideProposal` checks owner, 15-minute expiry and `open` status, then re-reads inside a transaction and refuses (or, for bulk rows, skips) anything that changed since the preview. Also enforced server-side: one price change per product per owner message (`pricedThisTurn`), no single-price edit of a product whose variants carry prices (the product page charges the variant price), no reopening a `cancelled` order, no cancelling an order whose `pending_payments` doc is still open (the BNPL sweep could mark it paid afterwards), tracking numbers `^[A-Za-z0-9-]{4,40}$`, and https-only image URLs from an allowlisted set of hosts (the card renders them). **The model cannot write a tracking URL at all**: it lands as a store-branded «تتبع الشحنة» button in the customer's status email and as a link on `/account`, and the model may have read it out of an injected product description. A new tracking number clears an existing `trackingUrl` (it would track the old parcel), and since m5azn writes both fields too, that decision is re-checked before it is written — on the immediate path in `expect`, on approval against the `trackingFrom` the card was built from. `set_order_status` with the current status and a tracking number saves the number instead of dropping it.
- **Undo compares before it writes, and is guarded like any other edit.** `prepareUndo` refuses when any field — **stock included** — no longer equals the action's `after`, and says which field moved and to what: a later manual, m5azn, supplier or CJ edit, or a sale, would otherwise be silently erased. (Restoring stock by difference assumed every change since was a sale, but m5azn and the supplier mirror write stock as absolute values, so it produced phantom units and mirrored them into the supplier's own count.) A change into or out of `cancelled` is never undone — cancelling is final, and the approval returns `reversible: false` so the panel shows no undo button on it. A bulk undo restores row by row and marks each restored target in `targets[]`, so a retry handles only the rest; it refuses outright when nothing could be restored rather than marking the action undone. A created product is hidden, never deleted. The model's `undo_change` returns an `undo` proposal whenever the revert would have needed approval if asked directly: any order status, anything the owner approved (`opId` starts with `proposal:`), a bulk edit, a creation, a price restored at/below cost or outside 0.2×–5× (and it counts against `pricedThisTurn`), a move back into a digital category. Only the panel's own **تراجع** button (`assistantUndo`) undoes directly — that is the owner. `undo_change` also refuses at once, with the numbers, whatever `prepareUndo` would refuse (`updateUndoRefusal`: a cancellation, a field changed since; a bulk edit with nothing left to restore), so the owner is never shown an **اعتمد** card that can only fail. An undo card states the real direction and the customer email (`orderEffects` from the current status to the restored one) and lists every field it writes (`restoreLines`); a bulk undo card lists its rows and counts only targets not yet restored, and approving it restores only those rows (`payload.docIds` → `prepareUndo(…, only)`), never a product that became restorable after the preview; a deleted product's target is closed (`missing: true`) so the action can finish. Undoing an order status emails the customer again when that status is one `onOrderUpdated` emails (processing, shipped, delivered, cancelled) — the status email itself can never be recalled. **There is still deliberately no tool for `paymentStatus`, supplier dues, settlements, settings, users, or variant prices**: a cash order marked paid would be counted twice by `isRevenue`.
- **Cost is a design constraint.** Two cache breakpoints (the frozen system block, which must stay byte-stable — no date, no store name interpolated into it — and a rolling one on the last message each round), tool results trimmed to a few fields per row, `output_config: {effort}` default `low`, one model with no cascade, max 6 rounds / 12 tool calls / 4096 output tokens. `storeProblems` is ~10 plain queries cached for 6h in `storeAudit/latest`, so "what's wrong with the store" reads one doc instead of sweeping the catalog — and the audit, not the model, is what finds defects. Every question appends to `assistantUsage/{uid}_{YYYY-MM-DD}` (token counts + SAR estimate, Riyadh day) and is capped by `assistantDailyTokenCap`.
- **The client must pass `{ timeout: 540000 }` to `httpsCallable`.** `@firebase/functions` defaults to 70s, which would abort a tool loop that the 540s function would have finished.

New `settings/ai` fields (admin-only doc, managed from the panel's gear and from the Settings page's «الذكاء الاصطناعي» tab): `assistantModel` (an id outside the allowed list falls back to the default via `pickModel`), `assistantEffort`, `assistantEnabled`, `assistantDailyTokenCap` (20k–20M tokens). New collections `assistantActions`, `assistantProposals`, `assistantLogs`, `assistantUsage`, `storeAudit` have **no** rule block on purpose — the deny-all catch-all keeps the browser out and the admin SDK bypasses rules.

### Services (`src/services/`)

Each file wraps a single external integration:
- `firestore.ts` — all Firestore CRUD (products, orders, users, categories, settings, contact messages, CJ settings)
- `storage.ts` — Firebase Storage uploads
- `paypal.ts`, `tabby.ts`, `tamara.ts`, `tap.ts`, `neoleap.ts` — payment gateway clients (call the matching Cloud Functions)
- `cjDropshipping.ts`, `yakkyofy.ts` — dropshipping supplier API clients
- `suppliers.ts` — supplier-portal callables and `supplierProducts`/`supplierOrders` queries
- `m5azn.ts` — client for the WooCommerce-compatible key management functions (`wooGenerateKeys`/`wooGetKeysStatus`/`wooSetEnabled`)
- `translate.ts` — client for the product translation functions
- `apiIntegration.ts` — generic external product-feed integration helpers (custom/FakeStore-style providers, sync to Firestore)
- `productScraper.ts` / `scraperService.ts` — Amazon and external product scraping

They all call functions through `getFunctions()` with no region argument, i.e. the default `us-central1`.

### Cloud Functions (`functions/src/index.ts`)

Most function entry points live in one large file (~3.7k lines); the supplier, NeoLeap and WooCommerce functions are defined in their own modules and re-exported from the top of it. Supporting modules are sibling files (`cjClient.ts`, `paypalClient.ts`, `tabbyClient.ts`, `tamaraClient.ts`, `tapClient.ts`, `neoleapClient.ts`, `yakkyofyClient.ts`, `translateClient.ts`, `autoTranslate.ts`, `wooCommerceApi.ts`, `emailService.ts`, `amazonScraper.ts`, `suppliers.ts`, `neoleap.ts`).

**Everything here is the Firebase Functions *v1* API** (`import * as functions from "firebase-functions"`, SDK 5.x): callables are `functions.https.onCall(async (data, context) => …)` and triggers are `functions.firestore.document(...)`. No function sets a region, so everything deploys to `us-central1` and HTTP endpoints look like `https://us-central1-jabouri-digital-library.cloudfunctions.net/<name>`. Keep new functions on v1 — the shared helpers (`verifyAdmin(context.auth)`, `requireAdmin`) take a v1 `context`.

Key function groups:
- **Payments**: `paypalCreateOrder/CaptureOrder/GetOrderStatus`; `tabbyCreateCheckout/CapturePayment/GetPaymentStatus` (+ settings/test functions); `tamaraCreateCheckout/GetPaymentStatus/AuthorizeOrder` (+ settings/test functions); `tapCreateCharge/GetChargeStatus/GetPublicKey/Webhook` (+ settings/test functions)
- **CJ Dropshipping**: search, product detail/variants/inventory/categories, `cjImportProducts`, shipping checks (`cjCheckShipping`, `cjHideUnshippableProducts`), freight calc, order create/confirm/pay/list/track, `cjCompleteStuckOrders`, balance, `cjSyncOrderStatuses`, `cjImageProxy` (CORS proxy, `onRequest`)
- **Yakkyofy**: mirrors the CJ function surface (search, product detail/variants/categories, order create/get/list/tracking, balance, sync)
- **Translation** (English → Arabic), two paths:
  - `translateProductNamesFree` (`autoTranslate.ts`) uses the free, keyless MyMemory service. It serializes calls at ≥1.2s intervals and throws `TranslationQuotaError` when the daily quota runs out.
  - `translateProducts` (`translateClient.ts`) uses the Anthropic API (Claude), with the key from Firestore `settings/ai` or the `ANTHROPIC_API_KEY` env var, configured from the dashboard Settings page («الذكاء الاصطناعي» tab).
- **NeoLeap** (`neoleapClient.ts` + `neoleap.ts`): Saudi gateway on the Tranportal protocol — params are serialized to `key=value&…`, AES-CBC encrypted into `trandata` with the Terminal Resource Key and the fixed IV `PGKEYENCDECIVSPC`, POSTed to `hosted.htm`; the gateway replies `paymentId:paymentURL` and the customer is redirected. The result returns encrypted to `neoleapCallback`, which decrypts it and only then creates/marks the order paid (`pending_payments/{ref}` → `orders/{ref}`, idempotent, same model as Tap). **The cipher key size is unconfirmed** until NeoLeap's official integration guide arrives, so `cipherMode` (`aes-256-raw` | `aes-128-hex` | `aes-128-raw`) is a setting, and `neoleapDetectCipher` identifies the right one from a real encrypted response. Credentials live in `settings/neoleap` (admin-only); only `settings/store.payments.neoleapEnabled` is public, which is what Checkout reads to decide whether to show the method. **NeoLeap blocks non-whitelisted IPs (SAMA requirement)** — its outbound-facing functions are the only ones wrapped in `functions.runWith(egressOptions)` (VPC connector + `ALL_TRAFFIC` egress), and that connector needs Cloud NAT with a static IP registered with NeoLeap before anything works. **That networking has been torn down to stop its monthly cost** while the integration is still unconfirmed: the `neoleap-nat` NAT and `neoleap-router` are deleted, and `neoleap-connector` + the `neoleap-static-ip` address (34.136.57.200) are being released; the `neoleap-vpc` network and `neoleap-subnet` stay (they cost nothing). So `egressOptions` is now conditional — `NEOLEAP_VPC_CONNECTOR` is commented out in `functions/.env`, which makes it `{}` and lets the functions deploy with no VPC routing. Before enabling NeoLeap for real: re-create the static IP, Cloud NAT/router and the connector, register the **new** IP with NeoLeap (the old one is gone for good), then restore that variable.
- **WooCommerce compatibility**: the `wcApi` HTTP function serves `/wp-json/**` routes (rewritten in `firebase.json`), authenticating either by HTTP Basic or `?consumer_key=&consumer_secret=` against `settings/wooKeys`; outbound webhooks are queued in `wooWebhooks`. `wooGenerateKeys`/`wooGetKeysStatus`/`wooSetEnabled` manage those credentials for the m5azn integration.
- **Triggers**: `onOrderCreated` auto-forwards orders to CJ when `autoForwardOrders: true` in settings and routes cash-on-delivery orders to suppliers; `onOrderUpdated` reacts to order status/payment changes; `onSupplierOrderUpdated` syncs supplier status back up to the parent order.
- **Scheduled**: `bnplReconcilePendingPayments` — the only `functions.pubsub.schedule` function in the repo (every 30 min, Asia/Riyadh, `runWith` 540s). Deploying it creates a Cloud Scheduler job, and it needs the `pending_payments` composite index (`paymentMethod` ASC + `createdAt` ASC) in `firestore.indexes.json` — without the index every run fails. It is what makes the Tamara/Tabby money path whole, so don't drop it from a partial `--only functions:` deploy.
- **Email**: `sendOrderConfirmationEmail`, `sendOrderStatusUpdateEmail` helpers in `emailService.ts` (Nodemailer). With no SMTP settings stored, sending is skipped silently rather than failing the order.
- **Scraping**: `scrapeProductFromUrl`

Firebase project is `jabouri-digital-library` (`.firebaserc`).

### Styling

Three layers, applied in this order — a visual change usually belongs in the *last* layer that already styles the element, or it just gets overridden:
1. `src/styles/globals.css` — CSS variables (navy `--primary`, orange `--secondary`, gradients, shadows), the Tajawal `@import`, and `direction: rtl` on `body`.
2. `src/styles/premium.css` + `src/styles/pages-premium.css` — global "premium" overlay, imported once in `App.tsx`.
3. Per-component `X.css` plus an `X.premium.css` overlay beside it (Header, Footer, ProductCard, Home), imported by the component itself.

`useScrollReveal` (mounted once in `App.tsx`) observes every element carrying `data-reveal` or `data-reveal-stagger` and adds `is-revealed` when it scrolls into view — no per-page wiring needed, and it short-circuits to "everything visible" under `prefers-reduced-motion`.

### Hosting & caching

`firebase.json` sets `Cross-Origin-Opener-Policy: same-origin-allow-popups` site-wide — the Google sign-in popup breaks under a stricter COOP, so don't tighten it. HTML, `/`, `/dashboard` and extension-less routes are served `no-store`, while hashed `assets/*` are `immutable` for a year; that split is what makes the `lazyWithRetry` one-shot reload necessary right after a deploy. `index.html` also carries a `domain-verification` meta tag (e-commerce licensing) that must stay byte-identical, plus preconnects to Firestore/Storage/Functions/Fonts.

`vercel.json` exists with a bare SPA rewrite, but Firebase Hosting is the real target — it is the only one that routes `/wp-json/**` to `wcApi`.

## Key Conventions

- **All user-facing text is in Arabic.** Products always have both `name` (Arabic) and `nameEn` (English) fields; source code comments are frequently in Arabic too — match the language of the file you are editing.
- **Currency**: SAR displayed with `Intl.NumberFormat('ar-SA')`. PayPal processes in USD at a 0.27 conversion rate.
- **RTL**: Enforced globally via CSS. Font is Tajawal (Google Fonts).
- **Admin check**: `user?.role === 'admin'` or `useStore().isAdmin()`.
- **Image uploads**: Firebase Storage. CJ product images are proxied via the `cjImageProxy` Cloud Function to avoid CORS.
- **PayPal is in live mode** — not sandbox.
- **Production builds strip `console.*` and `debugger`** (`esbuild.drop` in `vite.config.ts`), so frontend logging only shows up in `npm run dev`. `vite.config.ts` also hand-splits the `vendor-react` / `vendor-firebase` / `vendor-ui` chunks — a new heavy dependency usually wants a line there.

## Data Models (Key Fields)

Types live in `src/types/index.ts`; `FirestoreOrder` and settings interfaces are in `src/services/firestore.ts`.

**Product**: `name` (ar), `nameEn`, `price`, `oldPrice`, `category` (id or name — see above), `subcategory`, `images[]`, `stock`, `featured`, `hasVariants`, `variants[]`, `shipsToSA`. CJ products additionally carry `isCJProduct`, `cjProductId`, `cjSku`, `cjSourcePrice`; supplier-portal products carry `isSupplierProduct`, `supplierId`, `supplierProductId`, `supplierPrice`.

**Order**: `status` (pending → processing → shipped → delivered → cancelled), `paymentStatus` (pending → paid — **written only by the gateways**: a cash-on-delivery or bank-transfer order never gets `paymentStatus: 'paid'`, not even after `delivered`, and there is no admin "mark as paid" control. Cash is the checkout default, so anything that computes revenue must count a `delivered` cash/bank order as collected — see `isRevenue` in `functions/src/assistantRead.ts` — or it silently drops the store's dominant payment method), `paypalOrderId`, `paypalCaptureId`, `tapChargeId`. CJ orders add `isCJOrder`, `cjOrderId`, `cjOrderNum`, `trackingNumber`. Firestore rules only let a customer create their own order with `status == 'pending'`; all later updates are admin/functions-only.

**Category**: `name` (ar), `nameEn`, `icon` (Lucide icon name), `subcategories[]`, `order` (sort index), `noShipping` (digital category).

## Environment

Copy `.env.example` to `.env` and fill in the `VITE_FIREBASE_*` keys + `VITE_PAYPAL_CLIENT_ID` before running or building. They are inlined at build time, so a build made without `.env` initializes Firebase with undefined config and ships a blank page. `src/config/firebase.ts` also reads `VITE_FIREBASE_MEASUREMENT_ID` (for `getAnalytics`), which `.env.example` does not list. Firebase emulator (`npm run serve` in `functions/`) is used for local function development. Other provider credentials (Tabby, Tamara, Tap, NeoLeap, CJ, Yakkyofy, Anthropic, SMTP) are configured at runtime from the dashboard Settings pages and stored in Firestore `settings/*` docs rather than as build-time env vars.

`.github/copilot-instructions.md` predates most integrations (it says Node 20, PayPal/CJ only, and a globally-synced product catalog) — where it disagrees with this file, trust this file and the code.
