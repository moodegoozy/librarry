"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.wcApi = void 0;
exports.deliverWooWebhook = deliverWooWebhook;
exports.buildWooOrderPayload = buildWooOrderPayload;
/**
 * WooCommerce-Compatible REST API for m5azn integration
 * ====================================================
 * m5azn uses the WooCommerce REST API v3 protocol to sync products,
 * stock, and orders. This function emulates the relevant endpoints
 * against our Firestore data.
 *
 * Public URL after deploy:
 *   https://<region>-<project>.cloudfunctions.net/wcApi/wp-json/wc/v3/...
 *
 * Also reachable via Firebase Hosting rewrite at:
 *   https://<your-domain>/wp-json/wc/v3/...
 *
 * Auth (WooCommerce standard):
 *   - HTTP Basic:   Authorization: Basic base64(consumer_key:consumer_secret)
 *   - Query string: ?consumer_key=ck_...&consumer_secret=cs_...
 *
 * Keys are generated from the dashboard and stored at:
 *   settings/wooKeys  { consumerKey, consumerSecretHash, enabled, ... }
 *
 * Implemented endpoints (subset m5azn needs):
 *   GET    /wp-json/wc/v3/                          - root (returns namespaces)
 *   GET    /wp-json/wc/v3/system_status             - returns minimal store info
 *   GET    /wp-json/wc/v3/products                  - list products
 *   GET    /wp-json/wc/v3/products/:id              - single product
 *   POST   /wp-json/wc/v3/products                  - create product
 *   PUT    /wp-json/wc/v3/products/:id              - update product
 *   DELETE /wp-json/wc/v3/products/:id              - delete product
 *   GET    /wp-json/wc/v3/products/categories       - list categories
 *   POST   /wp-json/wc/v3/products/categories       - create category
 *   GET    /wp-json/wc/v3/orders                    - list orders
 *   GET    /wp-json/wc/v3/orders/:id                - single order
 *   PUT    /wp-json/wc/v3/orders/:id                - update order (status/tracking)
 */
const functions = __importStar(require("firebase-functions"));
const admin = __importStar(require("firebase-admin"));
const crypto_1 = require("crypto");
const stock_1 = require("./stock");
const KEYS_DOC = "settings/wooKeys";
// ---------- Helpers ----------
function sha256(s) {
    return (0, crypto_1.createHash)("sha256").update(s).digest("hex");
}
function safeEqual(a, b) {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    if (ba.length !== bb.length)
        return false;
    return (0, crypto_1.timingSafeEqual)(ba, bb);
}
function sendJson(res, status, body) {
    res.set("Content-Type", "application/json; charset=utf-8");
    res.set("Access-Control-Allow-Origin", "*");
    res.status(status).send(JSON.stringify(body));
}
function parseBody(req) {
    if (!req.body)
        return {};
    if (typeof req.body === "string") {
        try {
            return JSON.parse(req.body);
        }
        catch (_a) {
            return {};
        }
    }
    return req.body;
}
function extractCreds(req) {
    // 1) Basic Auth
    const authHeader = req.get("Authorization") || req.get("authorization");
    if (authHeader && authHeader.toLowerCase().startsWith("basic ")) {
        try {
            const decoded = Buffer.from(authHeader.slice(6).trim(), "base64").toString("utf8");
            const idx = decoded.indexOf(":");
            if (idx > 0) {
                return { key: decoded.slice(0, idx), secret: decoded.slice(idx + 1) };
            }
        }
        catch ( /* ignore */_a) { /* ignore */ }
    }
    // 2) Query params
    const qKey = req.query.consumer_key || "";
    const qSecret = req.query.consumer_secret || "";
    if (qKey && qSecret)
        return { key: qKey, secret: qSecret };
    return null;
}
async function authenticate(req) {
    const creds = extractCreds(req);
    if (!creds)
        return { ok: false, reason: "Missing consumer_key / consumer_secret" };
    const snap = await admin.firestore().doc(KEYS_DOC).get();
    if (!snap.exists)
        return { ok: false, reason: "Integration not configured" };
    const data = snap.data();
    if (data.enabled === false)
        return { ok: false, reason: "Integration disabled" };
    if (!data.consumerKey || !data.consumerSecretHash) {
        return { ok: false, reason: "Keys not generated yet" };
    }
    if (!safeEqual(creds.key, data.consumerKey)) {
        return { ok: false, reason: "Invalid consumer_key" };
    }
    if (!safeEqual(sha256(creds.secret), data.consumerSecretHash)) {
        return { ok: false, reason: "Invalid consumer_secret" };
    }
    return { ok: true };
}
// ---------- Numeric IDs (WooCommerce compatibility) ----------
/**
 * ووكومرس يُرجع المعرّفات كأعداد صحيحة دائماً، بينما معرّفات Firestore نصوص.
 * العملاء المكتوبون لووكومرس (مثل مخازن) يخزّنونها في أعمدة رقمية، فتتحوّل
 * كل المعرّفات النصية إلى 0 وتصبح السجلات غير قابلة للتمييز.
 *
 * لذلك نشتق عدداً صحيحاً ثابتاً (نفس المعرّف ⇒ نفس الرقم دائماً) من معرّف
 * المستند، ونحلّه عكسياً عند الاستقبال.
 */
function stableIntId(docId) {
    // FNV-1a 32-bit، ثم نُبقيه موجباً ضمن 31 بت
    let hash = 0x811c9dc5;
    for (let i = 0; i < docId.length; i++) {
        hash ^= docId.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0) % 2147483647 || 1;
}
// ذاكرة مؤقتة لحل الرقم → معرّف المستند (تُعاد البناء عند أول إخفاق)
const idCache = new Map();
async function resolveDocId(db, collection, rawId) {
    var _a;
    // معرّف Firestore نصي (توافق رجعي) — نستخدمه كما هو
    if (!/^\d+$/.test(rawId))
        return rawId;
    const numeric = Number(rawId);
    const cached = (_a = idCache.get(collection)) === null || _a === void 0 ? void 0 : _a.get(numeric);
    if (cached)
        return cached;
    const snap = await db.collection(collection).select().get();
    const map = new Map();
    snap.docs.forEach((d) => map.set(stableIntId(d.id), d.id));
    idCache.set(collection, map);
    return map.get(numeric) || null;
}
// ---------- Field mappers ----------
function toIsoString(v) {
    if (!v)
        return new Date().toISOString();
    // Firestore Timestamp-like
    const anyV = v;
    if (typeof (anyV === null || anyV === void 0 ? void 0 : anyV.toDate) === "function")
        return anyV.toDate().toISOString();
    if (typeof (anyV === null || anyV === void 0 ? void 0 : anyV.seconds) === "number")
        return new Date(anyV.seconds * 1000).toISOString();
    if (v instanceof Date)
        return v.toISOString();
    if (typeof v === "string")
        return v;
    return new Date().toISOString();
}
/**
 * خريطة لحل تصنيف المنتج مهما كانت طريقة تخزينه.
 *
 * حقل `category` في المنتجات غير موحّد تاريخياً: أغلب المنتجات تخزّن
 * **معرّف** مستند التصنيف، وبعضها يخزّن الاسم العربي أو الإنجليزي.
 * لذلك نفهرس التصنيف بمفاتيحه الثلاثة (المعرّف، الاسم العربي، الاسم
 * الإنجليزي) حتى تُطابَق كل الحالات وتظهر الأسماء الصحيحة لمخازن.
 */
async function buildCategoryMap(db) {
    const snap = await db.collection("categories").get();
    const map = new Map();
    snap.docs.forEach((d) => {
        const c = d.data();
        const name = c.name || c.nameEn || "";
        const slug = (c.nameEn || c.name || "")
            .toString()
            .toLowerCase()
            .replace(/\s+/g, "-");
        const info = { id: stableIntId(d.id), name, slug };
        map.set(d.id, info);
        if (c.name)
            map.set(c.name, info);
        if (c.nameEn)
            map.set(c.nameEn, info);
    });
    return map;
}
function productToWoo(id, p, categoryMap) {
    var _a, _b, _c, _d, _e, _f;
    const price = Number((_a = p.price) !== null && _a !== void 0 ? _a : 0);
    const regular = Number((_c = (_b = p.oldPrice) !== null && _b !== void 0 ? _b : p.price) !== null && _c !== void 0 ? _c : 0);
    const stock = Number((_d = p.stock) !== null && _d !== void 0 ? _d : 0);
    const images = (p.images || []).map((src, i) => ({
        id: i + 1,
        src,
        name: p.name || "",
        alt: p.nameEn || p.name || "",
    }));
    const catInfo = p.category ? categoryMap === null || categoryMap === void 0 ? void 0 : categoryMap.get(String(p.category)) : undefined;
    const categories = p.category
        ? [
            {
                // نُعيد الاسم المقروء دائماً — لا معرّف المستند الخام
                id: (_e = catInfo === null || catInfo === void 0 ? void 0 : catInfo.id) !== null && _e !== void 0 ? _e : 0,
                name: (catInfo === null || catInfo === void 0 ? void 0 : catInfo.name) || String(p.category),
                slug: (catInfo === null || catInfo === void 0 ? void 0 : catInfo.slug) || String(p.category),
            },
        ]
        : [];
    return {
        id: stableIntId(id),
        name: p.name || p.nameEn || "",
        slug: (p.nameEn || p.name || "").toString().toLowerCase().replace(/\s+/g, "-"),
        permalink: "",
        date_created: toIsoString(p.createdAt),
        date_created_gmt: toIsoString(p.createdAt),
        date_modified: toIsoString(p.updatedAt),
        date_modified_gmt: toIsoString(p.updatedAt),
        type: "simple",
        status: "publish",
        featured: !!p.featured,
        catalog_visibility: "visible",
        description: p.description || "",
        short_description: p.description || "",
        sku: p.sku || id,
        price: String(price),
        regular_price: String(regular || price),
        sale_price: price < regular ? String(price) : "",
        on_sale: price < regular,
        purchasable: stock > 0,
        total_sales: 0,
        virtual: false,
        downloadable: false,
        tax_status: "taxable",
        tax_class: "",
        manage_stock: true,
        stock_quantity: stock,
        stock_status: stock > 0 ? "instock" : "outofstock",
        backorders: "no",
        weight: "",
        dimensions: { length: "", width: "", height: "" },
        shipping_required: true,
        shipping_taxable: true,
        shipping_class: "",
        shipping_class_id: 0,
        reviews_allowed: true,
        average_rating: "0",
        rating_count: 0,
        related_ids: [],
        upsell_ids: [],
        cross_sell_ids: [],
        parent_id: 0,
        purchase_note: "",
        categories,
        tags: [],
        images,
        // نُعلن الخيارات كما نخزّنها — إعلانها فارغة يجعل المنصات الخارجية
        // تظن أن المنتج بلا خيارات فتُعيد إنشاءها أو تتجاهل فروق الأسعار
        attributes: (Array.isArray(p.variantTypes) ? p.variantTypes : []).map((vt, i) => ({
            id: i + 1,
            name: vt.name || "",
            position: i,
            visible: true,
            variation: true,
            options: (vt.options || []).map((o) => o.value || "").filter(Boolean),
        })),
        default_attributes: [],
        variations: (Array.isArray(p.variants) ? p.variants : []).map((v) => stableIntId(String(v.id || ""))),
        grouped_products: [],
        menu_order: 0,
        meta_data: [
            { id: 1, key: "supplier_price", value: (_f = p.supplierPrice) !== null && _f !== void 0 ? _f : null },
        ],
    };
}
/**
 * تحويل قيمة ووكومرس إلى رقم صالح.
 *
 * ووكومرس يرسل الأسعار والكميات كنصوص، وقد تأتي فارغة أو بفواصل آلاف
 * أو برمز عملة. تمريرها مباشرة إلى Number() ينتج NaN فيُخزَّن في المنتج
 * ويظهر للعميل «ليس رقماً». نُرجع undefined عند التعذّر فلا يُكتب الحقل.
 */
function toNumber(value) {
    if (value == null || value === "")
        return undefined;
    if (typeof value === "number")
        return Number.isFinite(value) ? value : undefined;
    if (typeof value === "string") {
        // نلتقط أول رقم صحيح في النص — يتجاوز رموز العملة («7.31 ر.س»)
        // وفواصل الآلاف («1,250.50») معاً
        const match = value.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
        if (!match)
            return undefined;
        const n = Number(match[0]);
        return Number.isFinite(n) ? n : undefined;
    }
    return undefined;
}
/**
 * المخزون من حمولة ووكومرس.
 *
 * منتجٌ «بلا إدارة مخزون» (`manage_stock: false`) يصل بـ`stock_quantity: null` و
 * `stock_status: "instock"` — كان يُنشأ بمخزون صفر فيُعطَّل بيعه، فيُسجَّل كمية غير
 * محدودة. وحالة `outofstock` بلا كمية = صفر. الكمية الرقمية تُقدَّم دائماً.
 * undefined حين لا تحمل الحمولة شيئاً من ذلك: تحديثٌ جزئي (PUT بالسعر وحده)
 * يجب ألا يمسّ المخزون.
 */
function wooStock(body) {
    const quantity = toNumber(body.stock_quantity);
    if (quantity !== undefined)
        return quantity;
    if (body.manage_stock === false && body.stock_status !== "outofstock") {
        return stock_1.UNLIMITED_STOCK;
    }
    if (body.stock_status === "outofstock")
        return 0;
    return undefined;
}
function wooToProduct(body) {
    var _a;
    const out = {};
    if (typeof body.name === "string")
        out.name = body.name;
    if (typeof body.description === "string")
        out.description = body.description;
    if (typeof body.short_description === "string" && !out.description) {
        out.description = body.short_description;
    }
    const regular = toNumber(body.regular_price);
    const sale = toNumber(body.sale_price);
    const plain = toNumber(body.price);
    // سعر البيع هو المخفّض إن وُجد، وإلا السعر المعلن
    const price = (_a = sale !== null && sale !== void 0 ? sale : plain) !== null && _a !== void 0 ? _a : regular;
    if (price !== undefined)
        out.price = price;
    // السعر القديم يُعرض مشطوباً — لا معنى له إن لم يكن أعلى من سعر البيع.
    // نُصفّره صراحةً عند عدم وجود خصم، وإلا بقي سعر قديم قديم مخزّن يُظهر
    // «وفّر ٠٫٠٠» بعد أن يتساوى السعران.
    if (regular !== undefined && price !== undefined && regular > price) {
        out.oldPrice = regular;
    }
    else if (price !== undefined) {
        out.oldPrice = null;
    }
    const stock = wooStock(body);
    if (stock !== undefined)
        out.stock = stock;
    if (typeof body.sku === "string")
        out.sku = body.sku;
    if (typeof body.featured === "boolean")
        out.featured = body.featured;
    if (Array.isArray(body.images)) {
        out.images = body.images
            .map((img) => (typeof img === "string" ? img : img.src || ""))
            .filter(Boolean);
    }
    if (Array.isArray(body.categories) && body.categories.length > 0) {
        const c = body.categories[0];
        out.category = c.name || c.slug || "";
    }
    return out;
}
function statusToWoo(s) {
    switch ((s || "").toLowerCase()) {
        case "pending": return "pending";
        case "processing": return "processing";
        case "shipped": return "on-hold"; // أقرب مكافئ
        case "delivered": return "completed";
        case "cancelled": return "cancelled";
        default: return s || "pending";
    }
}
function wooStatusToInternal(s) {
    if (!s)
        return undefined;
    switch (s.toLowerCase()) {
        case "pending": return "pending";
        case "processing": return "processing";
        case "on-hold": return "shipped";
        case "completed": return "delivered";
        case "cancelled": return "cancelled";
        case "refunded": return "cancelled";
        case "failed": return "cancelled";
        default: return s;
    }
}
/**
 * بناء خريطة معرّف المنتج ← الـ SKU المُعلن.
 *
 * بنود الطلب عندنا تحفظ معرّف المنتج فقط بلا SKU، بينما يتعرّف مخازن على
 * منتجاته بالـ SKU — فبند بـ SKU فارغ لا يُنفَّذ لديهم. نجلب الـ SKU من
 * المنتج نفسه بنفس القاعدة المستخدمة في /products (الحقل أو معرّف المستند).
 */
async function buildSkuMap(db, orders) {
    const ids = new Set();
    orders.forEach((o) => (o.items || []).forEach((it) => {
        if (it.productId)
            ids.add(String(it.productId));
    }));
    const map = new Map();
    if (ids.size === 0)
        return map;
    const idList = [...ids];
    // getAll محدود بعدد المستندات في الطلب الواحد، فنقسّم على دفعات
    for (let i = 0; i < idList.length; i += 100) {
        const chunk = idList.slice(i, i + 100);
        const snaps = await db.getAll(...chunk.map((pid) => db.doc(`products/${pid}`)));
        snaps.forEach((snap, idx) => {
            const pid = chunk[idx];
            const data = snap.data();
            map.set(pid, (data === null || data === void 0 ? void 0 : data.sku) || pid);
        });
    }
    return map;
}
function orderToWoo(id, o, skuMap) {
    const addr = o.address || {};
    const nameParts = (addr.fullName || o.customer || "").split(/\s+/);
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ");
    const billing = {
        first_name: firstName,
        last_name: lastName,
        company: "",
        address_1: addr.street || o.shippingAddress || "",
        address_2: addr.district || "",
        city: addr.city || "",
        state: "",
        postcode: addr.postalCode || "",
        country: addr.country || "SA",
        email: o.email || "",
        phone: addr.phone || o.phone || "",
    };
    const lineItems = (o.items || []).map((it, i) => ({
        id: i + 1,
        name: it.name || "",
        product_id: it.productId ? stableIntId(String(it.productId)) : 0,
        variation_id: 0,
        quantity: Number(it.quantity || 1),
        tax_class: "",
        subtotal: String(Number(it.price || 0) * Number(it.quantity || 1)),
        subtotal_tax: "0.00",
        total: String(Number(it.price || 0) * Number(it.quantity || 1)),
        total_tax: "0.00",
        taxes: [],
        meta_data: [],
        // الـ SKU هو ما يربط البند بمنتج المورّد؛ تركه فارغاً يعني طلباً
        // لا يستطيع مخازن تنفيذه
        sku: it.sku ||
            (it.productId ? (skuMap === null || skuMap === void 0 ? void 0 : skuMap.get(String(it.productId))) || "" : ""),
        price: Number(it.price || 0),
    }));
    return {
        id: stableIntId(id),
        parent_id: 0,
        // نُبقي معرّف Firestore كرقم الطلب المعروض — مفيد للمطابقة يدوياً
        number: id,
        order_key: `wc_order_${id}`,
        created_via: "rest-api",
        version: "8.0.0",
        status: statusToWoo(o.status),
        currency: "SAR",
        date_created: toIsoString(o.createdAt),
        date_created_gmt: toIsoString(o.createdAt),
        date_modified: toIsoString(o.updatedAt),
        date_modified_gmt: toIsoString(o.updatedAt),
        discount_total: "0.00",
        discount_tax: "0.00",
        shipping_total: String(Number(o.shippingCost || 0)),
        shipping_tax: "0.00",
        cart_tax: "0.00",
        total: String(Number(o.total || 0)),
        total_tax: "0.00",
        prices_include_tax: false,
        customer_id: 0,
        customer_ip_address: "",
        customer_user_agent: "",
        customer_note: o.notes || "",
        billing,
        shipping: billing,
        payment_method: o.paymentMethod || "",
        payment_method_title: o.paymentMethod || "",
        transaction_id: "",
        date_paid: o.paymentStatus === "paid" ? toIsoString(o.updatedAt) : null,
        date_paid_gmt: o.paymentStatus === "paid" ? toIsoString(o.updatedAt) : null,
        date_completed: null,
        date_completed_gmt: null,
        cart_hash: "",
        meta_data: [
            { id: 1, key: "_tracking_number", value: o.trackingNumber || "" },
            { id: 2, key: "_tracking_url", value: o.trackingUrl || "" },
        ],
        line_items: lineItems,
        tax_lines: [],
        shipping_lines: [],
        fee_lines: [],
        coupon_lines: [],
        refunds: [],
    };
}
/**
 * تحويل خيار ووكومرس إلى صيغة متغيّرات متجرنا.
 *
 * ووكومرس يصف الخيار بمصفوفة attributes: [{name:"اللون", option:"أحمر"}]
 * بينما متجرنا يخزّنها كخريطة {اللون: أحمر} ليسهل مطابقتها عند الشراء.
 */
function wooToVariant(raw) {
    var _a;
    const attrs = Array.isArray(raw.attributes)
        ? raw.attributes
        : [];
    const options = {};
    attrs.forEach((a) => {
        var _a, _b;
        const key = String(a.name || "").trim();
        const value = String((_b = (_a = a.option) !== null && _a !== void 0 ? _a : a.value) !== null && _b !== void 0 ? _b : "").trim();
        if (key && value)
            options[key] = value;
    });
    const regular = toNumber(raw.regular_price);
    const sale = toNumber(raw.sale_price);
    const price = (_a = sale !== null && sale !== void 0 ? sale : toNumber(raw.price)) !== null && _a !== void 0 ? _a : regular;
    // خيار بلا سعر ولا تمييز لا فائدة منه
    if (Object.keys(options).length === 0 && price === undefined)
        return null;
    const id = String(raw.id || "") ||
        String(raw.sku || "") ||
        Object.values(options).join("-") ||
        `v${Date.now()}`;
    const image = raw.image;
    const images = (image === null || image === void 0 ? void 0 : image.src) ? [image.src] : [];
    const variant = {
        id,
        sku: String(raw.sku || ""),
        options,
        images,
        supplierVariantId: String(raw.id || ""),
    };
    // بلا حقول مخزون لا يُكتب المخزون (القارئ يعدّ الغائب صفراً كما كان)
    const stock = wooStock(raw);
    if (stock !== undefined)
        variant.stock = stock;
    if (price !== undefined)
        variant.price = price;
    // السعر القديم يُعرض مشطوباً — فقط إن كان خصماً حقيقياً
    if (regular !== undefined && price !== undefined && regular > price) {
        variant.oldPrice = regular;
    }
    return variant;
}
/** الاتجاه المعاكس — لعرض الخيارات لعملاء ووكومرس */
function variantToWoo(v) {
    var _a, _b, _c, _d, _e, _f;
    const options = (v.options || {});
    return {
        id: stableIntId(String(v.id || "")),
        sku: v.sku || "",
        price: String((_a = v.price) !== null && _a !== void 0 ? _a : 0),
        regular_price: String((_c = (_b = v.oldPrice) !== null && _b !== void 0 ? _b : v.price) !== null && _c !== void 0 ? _c : 0),
        sale_price: v.oldPrice ? String((_d = v.price) !== null && _d !== void 0 ? _d : 0) : "",
        stock_quantity: Number((_e = v.stock) !== null && _e !== void 0 ? _e : 0),
        stock_status: Number((_f = v.stock) !== null && _f !== void 0 ? _f : 0) > 0 ? "instock" : "outofstock",
        manage_stock: true,
        attributes: Object.entries(options).map(([name, option]) => ({
            id: 0,
            name,
            option,
        })),
        image: Array.isArray(v.images) && v.images[0] ? { src: v.images[0] } : null,
    };
}
function webhookToWoo(id, d = {}) {
    return {
        id: stableIntId(id),
        name: d.name || "webhook",
        status: d.status || "active",
        topic: d.topic || "",
        resource: String(d.topic || "").split(".")[0] || "",
        event: String(d.topic || "").split(".")[1] || "",
        delivery_url: d.deliveryUrl || "",
        date_created: toIsoString(d.createdAt),
        date_modified: toIsoString(d.createdAt),
    };
}
/**
 * إطلاق ويبهوك ووكومرس للمشتركين في موضوع معيّن.
 *
 * يُستخدم لإخطار مخازن بالطلب الجديد فور إنشائه. التوقيع بنفس صيغة
 * ووكومرس (HMAC-SHA256 بالمفتاح السري، مُرمّز Base64) حتى يقبله الطرف
 * الآخر. الأخطاء تُسجَّل ولا تُرمى — فشل الإخطار يجب ألا يُفشل الطلب.
 */
async function deliverWooWebhook(topic, payload) {
    const db = admin.firestore();
    const all = await db.collection("wooWebhooks").get();
    // نطابق الموضوع بتساهل: بعض العملاء يسجّلون "order.created" وآخرون
    // "orders.create" أو بحالة أحرف مختلفة
    const wanted = topic.toLowerCase().replace(/s?\.(created?|create)$/, ".create");
    const docs = all.docs.filter((d) => {
        const t = String(d.data().topic || "")
            .toLowerCase()
            .replace(/s?\.(created?|create)$/, ".create");
        return t === wanted;
    });
    if (docs.length === 0) {
        console.log(`WC webhook: لا مشتركين في ${topic}. المسجّل حالياً: ` +
            (all.empty
                ? "(لا شيء — أعد الربط من مخازن)"
                : all.docs
                    .map((d) => `${d.data().topic} → ${d.data().deliveryUrl}`)
                    .join(" | ")));
        return;
    }
    const snap = { docs };
    const body = JSON.stringify(payload);
    const [resource, event] = topic.split(".");
    await Promise.all(snap.docs.map(async (doc) => {
        const d = doc.data();
        if (d.status && d.status !== "active")
            return;
        if (!d.deliveryUrl)
            return;
        const signature = (0, crypto_1.createHmac)("sha256", String(d.secret || ""))
            .update(body)
            .digest("base64");
        try {
            const resp = await fetch(String(d.deliveryUrl), {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "User-Agent": "WooCommerce/8.0 Hookshot (WordPress/6.4)",
                    "X-WC-Webhook-Source": "https://jaboore.com/",
                    "X-WC-Webhook-Topic": topic,
                    "X-WC-Webhook-Resource": resource || "",
                    "X-WC-Webhook-Event": event || "",
                    "X-WC-Webhook-Signature": signature,
                    "X-WC-Webhook-ID": String(stableIntId(doc.id)),
                    "X-WC-Webhook-Delivery-ID": String(Date.now()),
                },
                body,
            });
            console.log(`WC webhook ${topic} → ${d.deliveryUrl}: HTTP ${resp.status}`);
        }
        catch (error) {
            console.error(`WC webhook ${topic} → ${d.deliveryUrl} فشل:`, error instanceof Error ? error.message : error);
        }
    }));
}
/** يبني حمولة الطلب بصيغة ووكومرس — للاستخدام من مُشغّل إنشاء الطلب */
async function buildWooOrderPayload(orderId, order) {
    const db = admin.firestore();
    const o = order;
    const skuMap = await buildSkuMap(db, [o]);
    return orderToWoo(orderId, o, skuMap);
}
// ---------- Main handler ----------
exports.wcApi = functions.https.onRequest(async (req, res) => {
    // سجل موجز لكل طلب — ضروري لتشخيص تكاملات خارجية (مخازن) عند تكرار الطلبات
    console.log(`WC ${req.method} ${req.originalUrl || req.url} ua=${req.get("user-agent") || "-"}`);
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-WP-Nonce");
    res.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    // بدونها لا يستطيع عميل المتصفح قراءة ترويسات الترقيم فيفشل في معرفة آخر صفحة
    res.set("Access-Control-Expose-Headers", "X-WP-Total, X-WP-TotalPages");
    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }
    try {
        // Normalize the path. Accept both:
        //   /wp-json/wc/v3/...
        //   /wc/v3/...
        let raw = (req.path || "/").replace(/\/+$/, "");
        if (!raw)
            raw = "/";
        raw = raw.replace(/^\/wp-json/, "");
        if (!raw.startsWith("/wc/v3")) {
            // Root namespace probe
            if (raw === "" || raw === "/") {
                sendJson(res, 200, {
                    name: "Jabouri Store",
                    namespaces: ["wc/v3"],
                });
                return;
            }
            sendJson(res, 404, { code: "rest_no_route", message: "No route", data: { status: 404 } });
            return;
        }
        const sub = raw.slice("/wc/v3".length) || "/";
        // Root WC namespace
        if (sub === "/" || sub === "") {
            sendJson(res, 200, {
                namespace: "wc/v3",
                routes: {},
            });
            return;
        }
        // Auth (all WC endpoints require it)
        const auth = await authenticate(req);
        if (!auth.ok) {
            sendJson(res, 401, {
                code: "woocommerce_rest_authentication_error",
                message: auth.reason,
                data: { status: 401 },
            });
            return;
        }
        const method = req.method.toUpperCase();
        const parts = sub.split("/").filter(Boolean); // e.g. ["products","123"]
        const db = admin.firestore();
        // GET /system_status
        if (parts[0] === "system_status" && method === "GET") {
            sendJson(res, 200, {
                environment: { home_url: "", site_url: "", version: "8.0.0", wp_version: "6.4", language: "ar" },
                settings: { currency: "SAR", currency_symbol: "ر.س", currency_position: "right" },
            });
            return;
        }
        // ===== Products =====
        // فهرس الواجهة — عملاء ووكومرس يطلبونه للتحقق من صلاحية الرابط
        if (parts.length === 0 && method === "GET") {
            sendJson(res, 200, {
                namespace: "wc/v3",
                routes: {
                    "/wc/v3": {},
                    "/wc/v3/products": {},
                    "/wc/v3/products/categories": {},
                    "/wc/v3/products/attributes": {},
                    "/wc/v3/orders": {},
                    "/wc/v3/webhooks": {},
                    "/wc/v3/system_status": {},
                },
            });
            return;
        }
        /**
         * الخصائص (attributes) والويبهوكس.
         *
         * مخازن يطلبهما أثناء الربط قبل مزامنة المنتجات؛ وردّ 404 كان يوقف
         * العملية فتبقى المنتجات «غير مرتبطة». متجرنا لا يملك خصائص عامة
         * (الخيارات محفوظة داخل كل منتج)، ولا يحتاج ويبهوكس لأن الطلبات
         * تُرسل للمورّد من طرفنا — فنردّ استجابات صحيحة وفارغة بدل الخطأ.
         */
        if (parts[0] === "products" && parts[1] === "attributes") {
            if (method === "GET") {
                res.set("X-WP-Total", "0");
                res.set("X-WP-TotalPages", "1");
                sendJson(res, 200, parts.length === 2 ? [] : {});
                return;
            }
            if (method === "POST") {
                const body = parseBody(req);
                // نقبل الإنشاء شكلياً دون تخزين — لا نملك خصائص عامة
                sendJson(res, 201, {
                    id: Date.now(),
                    name: String(body.name || "attribute"),
                    slug: String(body.slug || body.name || "attribute"),
                    type: "select",
                    order_by: "menu_order",
                    has_archives: false,
                });
                return;
            }
            if (method === "PUT" || method === "PATCH" || method === "DELETE") {
                sendJson(res, 200, { id: Number(parts[2]) || 0, deleted: true });
                return;
            }
        }
        /**
         * الويبهوكس — كيف تصل الطلبات إلى مخازن.
         *
         * مخازن لا يسحب الطلبات دورياً، بل يسجّل ويبهوك ليصله إشعار فور
         * إنشاء الطلب. لذلك يجب حفظ التسجيل فعلياً هنا، وإطلاقه من مُشغّل
         * إنشاء الطلب (onOrderCreated) — الردّ الصوري يجعل الطرف الآخر
         * يظن أنه مشترك بينما لا يصله شيء.
         */
        if (parts[0] === "webhooks") {
            const col = db.collection("wooWebhooks");
            if (method === "GET") {
                if (parts.length === 1) {
                    const snap = await col.get();
                    const list = snap.docs.map((d) => webhookToWoo(d.id, d.data()));
                    res.set("X-WP-Total", String(list.length));
                    res.set("X-WP-TotalPages", "1");
                    sendJson(res, 200, list);
                    return;
                }
                const id = await resolveDocId(db, "wooWebhooks", parts[1]);
                const doc = id ? await col.doc(id).get() : null;
                if (!(doc === null || doc === void 0 ? void 0 : doc.exists)) {
                    sendJson(res, 404, {
                        code: "woocommerce_rest_webhook_invalid_id",
                        message: "Invalid webhook ID.",
                        data: { status: 404 },
                    });
                    return;
                }
                sendJson(res, 200, webhookToWoo(doc.id, doc.data()));
                return;
            }
            if (method === "POST" && parts.length === 1) {
                const body = parseBody(req);
                const deliveryUrl = String(body.delivery_url || "");
                if (!deliveryUrl) {
                    sendJson(res, 400, {
                        code: "woocommerce_rest_webhook_invalid_delivery_url",
                        message: "Delivery URL is required.",
                        data: { status: 400 },
                    });
                    return;
                }
                const record = {
                    name: String(body.name || "webhook"),
                    topic: String(body.topic || ""),
                    deliveryUrl,
                    secret: String(body.secret || ""),
                    status: String(body.status || "active"),
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                };
                // نفس الموضوع والوجهة = نفس الاشتراك؛ نُحدّثه بدل تكديس نسخ
                const existing = await col
                    .where("topic", "==", record.topic)
                    .where("deliveryUrl", "==", deliveryUrl)
                    .limit(1)
                    .get();
                const ref = existing.empty ? col.doc() : existing.docs[0].ref;
                await ref.set(record, { merge: true });
                const saved = await ref.get();
                console.log(`WC webhook registered: ${record.topic} → ${deliveryUrl}`);
                sendJson(res, 201, webhookToWoo(ref.id, saved.data()));
                return;
            }
            if (parts.length === 2) {
                const id = await resolveDocId(db, "wooWebhooks", parts[1]);
                if (!id) {
                    sendJson(res, 404, {
                        code: "woocommerce_rest_webhook_invalid_id",
                        message: "Invalid webhook ID.",
                        data: { status: 404 },
                    });
                    return;
                }
                if (method === "PUT" || method === "PATCH") {
                    const body = parseBody(req);
                    const update = {};
                    if (body.status != null)
                        update.status = String(body.status);
                    if (body.delivery_url != null) {
                        update.deliveryUrl = String(body.delivery_url);
                    }
                    if (body.topic != null)
                        update.topic = String(body.topic);
                    await col.doc(id).set(update, { merge: true });
                    const fresh = await col.doc(id).get();
                    sendJson(res, 200, webhookToWoo(id, fresh.data()));
                    return;
                }
                if (method === "DELETE") {
                    const doc = await col.doc(id).get();
                    const payload = webhookToWoo(id, doc.data());
                    await col.doc(id).delete();
                    sendJson(res, 200, payload);
                    return;
                }
            }
        }
        if (parts[0] === "products") {
            // /products/categories
            if (parts[1] === "categories") {
                if (parts.length === 2 && method === "GET") {
                    // ترقيم الصفحات إلزامي: عملاء ووكومرس (كمخازن) يطلبون الصفحات
                    // تباعاً حتى تعود صفحة فارغة. تجاهل `page` يجعلهم يدورون بلا نهاية.
                    const perPage = Math.min(Number(req.query.per_page) || 100, 100);
                    const page = Math.max(Number(req.query.page) || 1, 1);
                    const snap = await db.collection("categories").orderBy("order", "asc").get();
                    // عدد المنتجات الفعلي لكل تصنيف. بعض عملاء الاستيراد (كمخازن)
                    // يتجاهلون التصنيفات ذات count=0 فتبدو كلها فارغة.
                    // المنتجات تخزّن التصنيف بصيغ مختلفة (معرّف/اسم عربي/اسم إنجليزي)،
                    // لذا نقرأ حقل التصنيف لكل المنتجات مرة واحدة ونجمع العدّ بالذاكرة.
                    const tally = new Map();
                    try {
                        const prodSnap = await db
                            .collection("products")
                            .select("category")
                            .get();
                        prodSnap.docs.forEach((pd) => {
                            const value = pd.data().category;
                            if (!value)
                                return;
                            tally.set(value, (tally.get(value) || 0) + 1);
                        });
                    }
                    catch (err) {
                        console.error("category count failed:", err);
                    }
                    const allCats = snap.docs.map((d) => {
                        const c = d.data();
                        // نجمع كل الصيغ التي قد يكون المنتج مخزّناً بها
                        const count = (tally.get(d.id) || 0) +
                            (c.name ? tally.get(c.name) || 0 : 0) +
                            (c.nameEn && c.nameEn !== c.name ? tally.get(c.nameEn) || 0 : 0);
                        return {
                            id: stableIntId(d.id),
                            name: c.name || c.nameEn || "",
                            slug: (c.nameEn || c.name || "").toString().toLowerCase().replace(/\s+/g, "-"),
                            parent: 0,
                            description: "",
                            display: "default",
                            image: null,
                            menu_order: 0,
                            count,
                        };
                    });
                    const total = allCats.length;
                    const totalPages = Math.max(1, Math.ceil(total / perPage));
                    // شريحة الصفحة المطلوبة — تعود فارغة لما يتجاوز الطلبُ آخر صفحة
                    const pageCats = allCats.slice((page - 1) * perPage, page * perPage);
                    res.set("X-WP-Total", String(total));
                    res.set("X-WP-TotalPages", String(totalPages));
                    sendJson(res, 200, pageCats);
                    return;
                }
                if (parts.length === 2 && method === "POST") {
                    const body = parseBody(req);
                    const ref = await db.collection("categories").add({
                        name: body.name || "",
                        nameEn: body.slug || "",
                        icon: "Tag",
                        order: 999,
                        createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                    sendJson(res, 201, {
                        id: stableIntId(ref.id),
                        name: body.name,
                        slug: body.slug,
                    });
                    return;
                }
            }
            // خريطة التصنيفات لربط منتجات هذا الطلب بمعرّفات التصنيفات الحقيقية
            const categoryMap = await buildCategoryMap(db);
            // GET /products
            if (parts.length === 1 && method === "GET") {
                const perPage = Math.min(Number(req.query.per_page) || 50, 100);
                const page = Math.max(Number(req.query.page) || 1, 1);
                const search = (req.query.search || "").toLowerCase();
                const sku = req.query.sku || "";
                // نقرأ المجموعة ثم نرشّح ونُقسّم صفحات — يضمن أن X-WP-Total
                // و X-WP-TotalPages صحيحة، وأن الصفحات بعد الأخيرة تعود فارغة
                // فيتوقف العميل عن الطلب (وإلا دار بلا نهاية).
                const snap = await db.collection("products").get();
                let all = snap.docs.map((d) => productToWoo(d.id, d.data(), categoryMap));
                // البحث بالـ SKU يطابق ما نُعلنه فعلاً: المنتج بلا حقل sku يُعلن
                // معرّف المستند كـ SKU، فلا بد أن يجده البحث بذلك المعرّف —
                // وإلا رأت المنصات الخارجية منتجاً لا تستطيع ربطه أبداً.
                if (sku) {
                    const wanted = sku.trim().toLowerCase();
                    all = all.filter((p) => (p.sku || "").toLowerCase() === wanted);
                }
                if (search) {
                    all = all.filter((p) => p.name.toLowerCase().includes(search) ||
                        p.sku.toLowerCase().includes(search));
                }
                const total = all.length;
                const totalPages = Math.max(1, Math.ceil(total / perPage));
                const items = all.slice((page - 1) * perPage, page * perPage);
                res.set("X-WP-Total", String(total));
                res.set("X-WP-TotalPages", String(totalPages));
                sendJson(res, 200, items);
                return;
            }
            // POST /products
            if (parts.length === 1 && method === "POST") {
                const body = parseBody(req);
                // نُسجّل مفاتيح الحمولة وقيم الاسم — مخازن قد يرسل الاسم العربي
                // في حقل غير `name`، فبدون هذا نأخذ الحقل الخطأ ولا ندري
                console.log("WC product create payload:", JSON.stringify({
                    keys: Object.keys(body),
                    name: body.name,
                    slug: body.slug,
                    translations: body.translations,
                    meta_data: body.meta_data,
                }).slice(0, 1500));
                const data = wooToProduct(body);
                const ref = await db.collection("products").add({
                    // قيم افتراضية صالحة: منتج بلا سعر أو مخزون يظهر للعميل
                    // «ليس رقماً» ويكسر السلة والحسابات
                    name: "منتج",
                    nameEn: "",
                    description: "",
                    price: 0,
                    stock: 0,
                    category: "عام",
                    images: [],
                    featured: false,
                    ...data,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    source: "m5azn",
                });
                const created = await ref.get();
                sendJson(res, 201, productToWoo(ref.id, created.data(), categoryMap));
                return;
            }
            /**
             * خيارات المنتج (variations).
             *
             * مخازن يرسل الخيارات وفروق أسعارها عبر
             * POST /products/:id/variations/batch بعد إنشاء المنتج. بدون هذه
             * النقطة كانت تُرفض بـ404 وتضيع الخيارات وفروق الأسعار كلياً.
             */
            if (parts.length >= 3 && parts[2] === "variations") {
                const productId = await resolveDocId(db, "products", parts[1]);
                if (!productId) {
                    sendJson(res, 404, {
                        code: "woocommerce_rest_product_invalid_id",
                        message: "Invalid product ID.",
                        data: { status: 404 },
                    });
                    return;
                }
                const pRef = db.collection("products").doc(productId);
                const pDoc = await pRef.get();
                const pData = (pDoc.data() || {});
                const existing = Array.isArray(pData.variants)
                    ? pData.variants
                    : [];
                if (method === "GET") {
                    sendJson(res, 200, existing.map((v) => variantToWoo(v)));
                    return;
                }
                const body = parseBody(req);
                // batch: {create:[], update:[], delete:[]}
                const incoming = [];
                if (Array.isArray(body.create)) {
                    incoming.push(...body.create);
                }
                if (Array.isArray(body.update)) {
                    incoming.push(...body.update);
                }
                // إنشاء خيار مفرد (بلا batch)
                if (!body.create && !body.update && (body.attributes || body.regular_price)) {
                    incoming.push(body);
                }
                const deleteIds = Array.isArray(body.delete)
                    ? body.delete.map(String)
                    : [];
                // نبني الخيارات مع الاحتفاظ بالموجود ودمج المتطابق
                const merged = new Map();
                existing.forEach((v) => merged.set(String(v.id), v));
                deleteIds.forEach((id) => merged.delete(id));
                for (const raw of incoming) {
                    const variant = wooToVariant(raw);
                    if (variant)
                        merged.set(String(variant.id), variant);
                }
                const variants = [...merged.values()];
                // أنواع الخيارات تُشتق من الخيارات نفسها ليعرضها المتجر
                const typeMap = new Map();
                variants.forEach((v) => {
                    const opts = (v.options || {});
                    Object.entries(opts).forEach(([k, val]) => {
                        if (!typeMap.has(k))
                            typeMap.set(k, new Set());
                        if (val)
                            typeMap.get(k).add(val);
                    });
                });
                const variantTypes = [...typeMap.entries()].map(([name, values]) => ({
                    name,
                    options: [...values].map((value) => ({ name: value, value })),
                }));
                await pRef.update({
                    variants,
                    variantTypes,
                    hasVariants: variants.length > 0,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                console.log(`WC variations for ${productId}: ${variants.length} خيار، ` +
                    `${variantTypes.length} نوع`);
                sendJson(res, 200, {
                    create: variants.map((v) => variantToWoo(v)),
                    update: [],
                    delete: deleteIds.map((id) => ({ id: Number(id) || 0, deleted: true })),
                });
                return;
            }
            // /products/:id  (يقبل الرقم الصحيح أو معرّف Firestore)
            if (parts.length === 2) {
                const id = await resolveDocId(db, "products", parts[1]);
                if (!id) {
                    sendJson(res, 404, {
                        code: "woocommerce_rest_product_invalid_id",
                        message: "Invalid product ID.",
                        data: { status: 404 },
                    });
                    return;
                }
                const ref = db.collection("products").doc(id);
                const doc = await ref.get();
                if (!doc.exists) {
                    sendJson(res, 404, {
                        code: "woocommerce_rest_product_invalid_id",
                        message: "Invalid product ID.",
                        data: { status: 404 },
                    });
                    return;
                }
                if (method === "GET") {
                    sendJson(res, 200, productToWoo(id, doc.data(), categoryMap));
                    return;
                }
                if (method === "PUT" || method === "PATCH") {
                    const body = parseBody(req);
                    const data = wooToProduct(body);
                    await ref.update({
                        ...data,
                        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                    const fresh = await ref.get();
                    sendJson(res, 200, productToWoo(id, fresh.data(), categoryMap));
                    return;
                }
                if (method === "DELETE") {
                    await ref.delete();
                    sendJson(res, 200, { id: stableIntId(id), deleted: true });
                    return;
                }
            }
        }
        // ===== Orders =====
        if (parts[0] === "orders") {
            // GET /orders
            if (parts.length === 1 && method === "GET") {
                const perPage = Math.min(Number(req.query.per_page) || 50, 200);
                const page = Math.max(Number(req.query.page) || 1, 1);
                const status = req.query.status;
                const after = req.query.after;
                let q = db.collection("orders").orderBy("createdAt", "desc");
                if (status) {
                    const internal = wooStatusToInternal(status);
                    if (internal)
                        q = q.where("status", "==", internal);
                }
                if (after) {
                    const d = new Date(after);
                    if (!isNaN(d.getTime())) {
                        q = q.where("createdAt", ">=", admin.firestore.Timestamp.fromDate(d));
                    }
                }
                // نفس منطق المنتجات: ترقيم صفحات صحيح حتى يتوقف العميل عند آخر صفحة
                const snap = await q.get();
                const orderDocs = snap.docs.map((d) => d.data());
                const skuMap = await buildSkuMap(db, orderDocs);
                const all = snap.docs.map((d, i) => orderToWoo(d.id, orderDocs[i], skuMap));
                const total = all.length;
                const totalPages = Math.max(1, Math.ceil(total / perPage));
                const items = all.slice((page - 1) * perPage, page * perPage);
                res.set("X-WP-Total", String(total));
                res.set("X-WP-TotalPages", String(totalPages));
                sendJson(res, 200, items);
                return;
            }
            // /orders/:id  (يقبل الرقم الصحيح أو معرّف Firestore)
            if (parts.length === 2) {
                const id = await resolveDocId(db, "orders", parts[1]);
                if (!id) {
                    sendJson(res, 404, {
                        code: "woocommerce_rest_shop_order_invalid_id",
                        message: "Invalid order ID.",
                        data: { status: 404 },
                    });
                    return;
                }
                const ref = db.collection("orders").doc(id);
                const doc = await ref.get();
                if (!doc.exists) {
                    sendJson(res, 404, {
                        code: "woocommerce_rest_shop_order_invalid_id",
                        message: "Invalid order ID.",
                        data: { status: 404 },
                    });
                    return;
                }
                if (method === "GET") {
                    const one = doc.data();
                    sendJson(res, 200, orderToWoo(id, one, await buildSkuMap(db, [one])));
                    return;
                }
                if (method === "PUT" || method === "PATCH") {
                    const body = parseBody(req);
                    const update = {
                        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                        m5aznUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    };
                    if (typeof body.status === "string") {
                        const internal = wooStatusToInternal(body.status);
                        if (internal)
                            update.status = internal;
                    }
                    // tracking via meta_data array
                    if (Array.isArray(body.meta_data)) {
                        for (const m of body.meta_data) {
                            if ((m === null || m === void 0 ? void 0 : m.key) === "_tracking_number" && typeof m.value === "string") {
                                update.trackingNumber = m.value;
                            }
                            if ((m === null || m === void 0 ? void 0 : m.key) === "_tracking_url" && typeof m.value === "string") {
                                update.trackingUrl = m.value;
                            }
                            if ((m === null || m === void 0 ? void 0 : m.key) === "_carrier" && typeof m.value === "string") {
                                update.carrier = m.value;
                            }
                        }
                    }
                    await ref.update(update);
                    const fresh = await ref.get();
                    const updated = fresh.data();
                    sendJson(res, 200, orderToWoo(id, updated, await buildSkuMap(db, [updated])));
                    return;
                }
            }
        }
        sendJson(res, 404, {
            code: "rest_no_route",
            message: `No route for ${method} ${sub}`,
            data: { status: 404 },
        });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : "Internal error";
        console.error("wcApi error:", err);
        sendJson(res, 500, {
            code: "woocommerce_rest_internal_error",
            message: msg,
            data: { status: 500 },
        });
    }
});
//# sourceMappingURL=wooCommerceApi.js.map