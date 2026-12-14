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
exports.customersOverview = exports.storeSettingsSummary = exports.supplierDues = exports.topProducts = exports.orderDetail = exports.listOrders = exports.searchProducts = exports.storeProblems = exports.storeOverview = void 0;
const admin = __importStar(require("firebase-admin"));
const assistantHelpers_1 = require("./assistantHelpers");
/**
 * أدوات القراءة. لا تُرجع أي بيانات تعريف عميل: لا اسم ولا جوال ولا بريد
 * ولا شارع ولا عنوان وطني ولا ملاحظات — المدينة فقط، لأنها تكفي للتحليل.
 * من أراد تفاصيل العميل يفتحها في لوحة التحكم حيث صلاحياته تسمح بذلك.
 */
const db = () => admin.firestore();
const ORDER_STATUSES = [
    "pending",
    "processing",
    "shipped",
    "delivered",
    "cancelled",
];
const PAYMENT_STATUSES = ["pending", "paid"];
// طرق الدفع كما تضعها صفحة الشراء (useMemo في Checkout.tsx)
const PAYMENT_METHODS = [
    "cash",
    "bank",
    "tamara",
    "tabby",
    "tap",
    "neoleap",
    "paypal",
];
/** سقف مسح الطلبات: نقرأ الأحدث ونرشّح في الذاكرة بدل فهارس مركّبة */
const ORDER_SCAN = 400;
const PRODUCT_SCAN = 3000;
const SUPPLIER_ORDER_SCAN = 800;
const productRow = (id, d) => ({
    id,
    name: (0, assistantHelpers_1.cut)(d.name, 90),
    nameEn: (0, assistantHelpers_1.cut)(d.nameEn, 60),
    price: (0, assistantHelpers_1.money)(d.price),
    oldPrice: d.oldPrice == null ? null : (0, assistantHelpers_1.money)(d.oldPrice),
    stock: Number(d.stock) || 0,
    category: (0, assistantHelpers_1.cut)(d.category, 60),
    // الحقل يكتبه cjHideUnshippableProducts وحده، فغيابه يعني ظاهر
    visible: d.shipsToSA !== false,
    images: Array.isArray(d.images) ? d.images.length : 0,
    featured: d.featured === true,
    fromSupplier: d.isSupplierProduct === true,
    supplierPrice: d.supplierPrice == null ? null : (0, assistantHelpers_1.money)(d.supplierPrice),
    needsTranslation: d.needsTranslation === true,
    hasVariants: d.hasVariants === true,
});
const PRODUCT_FIELDS = [
    "name",
    "nameEn",
    "price",
    "oldPrice",
    "stock",
    "category",
    "shipsToSA",
    "images",
    "featured",
    "isSupplierProduct",
    "supplierPrice",
    "needsTranslation",
    "hasVariants",
];
const scanProducts = async (limit) => {
    const snap = await db()
        .collection("products")
        .select(...PRODUCT_FIELDS)
        .limit(limit)
        .get();
    return snap.docs.map((doc) => productRow(doc.id, doc.data()));
};
const orderRow = (id, d) => {
    const address = (d.address || {});
    const items = Array.isArray(d.items) ? d.items : [];
    return {
        id,
        status: (0, assistantHelpers_1.cut)(d.status, 20) || "pending",
        paymentStatus: (0, assistantHelpers_1.cut)(d.paymentStatus, 20) || "pending",
        paymentMethod: (0, assistantHelpers_1.cut)(d.paymentMethod, 20) || "cash",
        total: (0, assistantHelpers_1.money)(d.total),
        city: (0, assistantHelpers_1.cut)(address.city, 40),
        createdAt: (0, assistantHelpers_1.toIso)(d.createdAt),
        itemCount: items.length,
        hasTracking: Boolean(d.trackingNumber),
        routedToSupplier: d.supplierRouted === true,
        hasNotes: Boolean(d.notes),
    };
};
const scanOrders = async (limit) => {
    const snap = await db()
        .collection("orders")
        .orderBy("createdAt", "desc")
        .limit(limit)
        .get();
    return snap.docs.map((doc) => ({
        id: doc.id,
        data: doc.data(),
        row: orderRow(doc.id, doc.data()),
    }));
};
const countOf = async (path) => {
    try {
        const agg = await db().collection(path).count().get();
        return agg.data().count;
    }
    catch (_a) {
        return -1;
    }
};
/**
 * المحصَّل فعلاً.
 *
 * نقطة حرجة: الدفع عند الاستلام والتحويل البنكي لا يكتبان
 * paymentStatus أبداً في هذا المتجر — البوابات وحدها تكتبه — والدفع عند
 * الاستلام هو الطريقة الافتراضية في الشراء. فلو اشترطنا "paid" وحده
 * لأسقطنا معظم الإيراد وأظهرنا للمالك أرقاماً أقل من حقيقتها بكثير.
 * فالطلب نقداً يُحتسب محصَّلاً عند التسليم.
 */
const COLLECT_ON_DELIVERY = ["cash", "bank"];
const isRevenue = (row) => {
    if (row.status === "cancelled")
        return false;
    if (row.paymentStatus === "paid")
        return true;
    return (row.status === "delivered" &&
        COLLECT_ON_DELIVERY.indexOf(row.paymentMethod) >= 0);
};
const storeOverview = async () => {
    const [orders, productCount, customerCount] = await Promise.all([
        scanOrders(ORDER_SCAN),
        countOf("products"),
        countOf("users"),
    ]);
    const startToday = (0, assistantHelpers_1.riyadhStartOfToday)();
    const day = 24 * 60 * 60 * 1000;
    const windows = [
        { key: "today", from: startToday },
        { key: "last7Days", from: startToday - 6 * day },
        { key: "last30Days", from: startToday - 29 * day },
    ];
    const totals = {};
    for (const w of windows) {
        let count = 0;
        let revenue = 0;
        for (const o of orders) {
            const at = (0, assistantHelpers_1.toMillis)(o.data.createdAt);
            if (at < w.from)
                continue;
            count++;
            if (isRevenue(o.row))
                revenue = (0, assistantHelpers_1.money)(revenue + o.row.total);
        }
        totals[w.key] = { orders: count, revenueSar: revenue };
    }
    // سلسلة ١٤ يوماً للاتجاه، بتوقيت الرياض
    const series = [];
    const byDay = new Map();
    for (const o of orders) {
        const at = (0, assistantHelpers_1.toMillis)(o.data.createdAt);
        if (at < startToday - 13 * day)
            continue;
        const key = (0, assistantHelpers_1.riyadhDayKey)(at);
        const entry = byDay.get(key) || { orders: 0, revenue: 0 };
        entry.orders++;
        if (isRevenue(o.row))
            entry.revenue = (0, assistantHelpers_1.money)(entry.revenue + o.row.total);
        byDay.set(key, entry);
    }
    for (let i = 13; i >= 0; i--) {
        const key = (0, assistantHelpers_1.riyadhDayKey)(startToday - i * day);
        const entry = byDay.get(key) || { orders: 0, revenue: 0 };
        series.push({ day: key, orders: entry.orders, revenueSar: entry.revenue });
    }
    const pending = orders.filter((o) => o.row.status === "pending").length;
    const processing = orders.filter((o) => o.row.status === "processing").length;
    // ينتظر دفعاً إلكترونياً فعلاً — لا يشمل طلبات الاستلام التي تُحصَّل يداً بيد
    const awaitingOnlinePayment = orders.filter((o) => o.row.status !== "cancelled" &&
        o.row.paymentStatus !== "paid" &&
        COLLECT_ON_DELIVERY.indexOf(o.row.paymentMethod) < 0).length;
    const cashPipeline = orders.filter((o) => o.row.status !== "cancelled" &&
        o.row.status !== "delivered" &&
        COLLECT_ON_DELIVERY.indexOf(o.row.paymentMethod) >= 0);
    const cashInPipeline = cashPipeline.length;
    const cashInPipelineSar = cashPipeline.reduce((sum, o) => (0, assistantHelpers_1.money)(sum + o.row.total), 0);
    return {
        scannedOrders: orders.length,
        scanLimit: ORDER_SCAN,
        productCount,
        customerCount,
        openOrders: {
            pending,
            processing,
            awaitingOnlinePayment,
            cashInPipeline,
            cashInPipelineSar,
        },
        totals,
        last14Days: series,
        timezone: "Asia/Riyadh",
        currency: "SAR",
        revenueRule: "المحصَّل = ما أكّدت البوابة دفعه + طلبات الاستلام/التحويل التي وصلت للعميل. غير المحصَّل = الباقي غير الملغى، ومعظمه نقد لم يُستلم بعد.",
        truncated: orders.length >= ORDER_SCAN,
    };
};
exports.storeOverview = storeOverview;
/**
 * فحص المشاكل — استعلامات مباشرة، لا رأي للنموذج فيها. النتيجة تُخزَّن في
 * storeAudit/latest وتُعاد كما هي إن كانت أحدث من ست ساعات، فسؤال «وش فيه
 * المتجر» يقرأ مستنداً واحداً بدل أن يمشّط الكتالوج في كل مرة.
 */
const AUDIT_TTL_MS = 6 * 60 * 60 * 1000;
const buildAudit = async () => {
    const [products, orders, categoriesSnap, supplierOrdersSnap, unverifiedPaymentsSnap, stalePaymentsSnap,] = await Promise.all([
        scanProducts(PRODUCT_SCAN),
        scanOrders(ORDER_SCAN),
        db().collection("categories").get(),
        db()
            .collection("supplierOrders")
            .orderBy("createdAt", "desc")
            .limit(SUPPLIER_ORDER_SCAN)
            .get(),
        // طلب أنشأه الخادم والبوابة أعطت حالة لا نعرفها: موجود لكن غير
        // مؤكّد الدفع، ولا إيميل ولا توجيه تلقائي حتى يُراجَع
        db()
            .collection("orders")
            .where("needsPaymentReview", "==", true)
            .limit(50)
            .get(),
        // ودفعة لم تُحسم خلال أسبوع: قد يكون عميلاً خُصم منه بلا طلب.
        // لولا هذا البند لبقي pending_payments_stale مجموعةً لا يقرأها أحد.
        // chargeSuspected فقط: الجلسات المهجورة التي سبقت نموذج الخادم لا
        // تحمل سلّة ولا دليل خصم، وكانت تُشبع هذا البند فتُخفي الحقيقي.
        db()
            .collection("pending_payments_stale")
            .where("chargeSuspected", "==", true)
            .limit(50)
            .get(),
    ]);
    // التصنيف قد يحمل معرّفاً أو اسماً — نطابق الثلاثة مثل resolveCategory
    const known = new Set();
    for (const doc of categoriesSnap.docs) {
        const d = doc.data();
        known.add((0, assistantHelpers_1.normalizeArabic)(doc.id));
        known.add((0, assistantHelpers_1.normalizeArabic)(d.name));
        known.add((0, assistantHelpers_1.normalizeArabic)(d.nameEn));
    }
    known.delete("");
    const pick = (rows, n = 20) => rows.slice(0, n).map((p) => ({ id: p.id, name: p.name || p.nameEn }));
    const visibleOutOfStock = products.filter((p) => p.visible && p.stock <= 0);
    // ما جُرّب قريباً بلا صورةٍ مطابقة لا يحجز مكاناً في العيّنة المخزّنة: كانت تعيد
    // أول ٦٠ بترتيب المعرّف نفسه بعد كل refresh
    const triedSnap = await db()
        .collection("assistantImageTried")
        .where("at", ">", Date.now() - IMAGE_TRIED_MS)
        .limit(1000)
        .get();
    const triedIds = new Set(triedSnap.docs.map((d) => d.id));
    const noImage = products.filter((p) => p.images === 0);
    const untried = noImage.filter((p) => !triedIds.has(p.id));
    const leftOut = noImage.length - untried.length;
    // ما ينتظر بطاقة صورٍ مفتوحة يُؤخَّر إلى آخر العيّنة: لو بقي أولها أعاد كل refresh
    // المنتجات نفسها، والمالك يريد أن يكمل بغيرها قبل أن يعتمد. يُفحص أول ١٢٠ فقط
    const carded = new Set();
    const head = untried.slice(0, NO_IMAGE_SCAN * 2).map((p) => p.id);
    for (let at = 0; at < head.length; at += 30) {
        const cards = await db()
            .collection("assistantProposals")
            .where("payload.productId", "in", head.slice(at, at + 30))
            .limit(500)
            .get();
        for (const doc of cards.docs) {
            const d = (doc.data() || {});
            if (d.kind === "image_add" && d.status === "open" && Number(d.expiresAtMs) > Date.now()) {
                carded.add(String((d.payload || {}).productId || ""));
            }
        }
    }
    const fresher = [
        ...untried.filter((p) => !carded.has(p.id)),
        ...untried.filter((p) => carded.has(p.id)),
    ];
    const noArabicName = products.filter((p) => !assistantHelpers_1.ARABIC_PATTERN.test(p.name));
    const orphanCategory = products.filter((p) => !p.category || !known.has((0, assistantHelpers_1.normalizeArabic)(p.category)));
    const belowCost = products.filter((p) => p.fromSupplier &&
        p.supplierPrice != null &&
        p.supplierPrice > 0 &&
        p.price <= p.supplierPrice);
    const freePrice = products.filter((p) => p.price <= 0);
    const badOldPrice = products.filter((p) => p.oldPrice != null && p.oldPrice > 0 && p.oldPrice <= p.price);
    const untranslated = products.filter((p) => p.needsTranslation);
    const twoDays = Date.now() - 2 * 24 * 60 * 60 * 1000;
    const paidUnshipped = orders.filter((o) => o.row.paymentStatus === "paid" &&
        (o.row.status === "pending" || o.row.status === "processing") &&
        (0, assistantHelpers_1.toMillis)(o.data.createdAt) < twoDays);
    let deliveredUnsettled = 0;
    let cancelRequests = 0;
    for (const doc of supplierOrdersSnap.docs) {
        const d = doc.data();
        if (d.status === "delivered" && d.settlementStatus !== "paid") {
            deliveredUnsettled++;
        }
        if (d.cancelRequest)
            cancelRequests++;
    }
    const productsCapped = products.length >= PRODUCT_SCAN;
    const ordersCapped = orders.length >= ORDER_SCAN;
    const truncated = productsCapped || ordersCapped;
    // الجملة تسمّي ما امتلأ فعلاً: تعليق "الأعداد ناقصة" على فحوص المنتجات
    // وهي كاملة يجعل المالك يشكّ في رقم صحيح ويطمئن على الناقص.
    const coverage = productsCapped && ordersCapped
        ? "بلغ المسح سقفه في المنتجات والطلبات: كل الأعداد أدناه جزئية، فاذكر ذلك."
        : productsCapped
            ? "بلغ مسح المنتجات سقفه: فحوص المنتجات جزئية، أما فحوص الطلبات فكاملة."
            : ordersCapped
                ? "بلغ مسح الطلبات سقفه: فحوص الطلبات جزئية، أما فحوص المنتجات فكاملة."
                : "المسح غطّى الكتالوج والطلبات المقروءة كاملة.";
    return {
        generatedAt: new Date().toISOString(),
        scanned: { products: products.length, orders: orders.length },
        scanLimits: { products: PRODUCT_SCAN, orders: ORDER_SCAN },
        truncated,
        coverage,
        problems: {
            visibleButOutOfStock: {
                count: visibleOutOfStock.length,
                sample: pick(visibleOutOfStock),
                fix: "اخفِ المنتج أو حدّث مخزونه",
            },
            noImage: {
                count: noImage.length,
                ...(leftOut > 0 ? { leftOut } : {}),
                sample: pick(fresher, NO_IMAGE_SCAN),
                fix: "أضف صورة — المنتج بلا صورة يظهر بصورة بديلة",
            },
            nameNotArabic: {
                count: noArabicName.length,
                sample: pick(noArabicName),
                fix: "أعد صياغة الاسم بالعربية",
            },
            categoryNotFound: {
                count: orphanCategory.length,
                sample: pick(orphanCategory),
                fix: "اربط المنتج بتصنيف موجود — وإلا لا يظهر في أي صفحة تصنيف",
            },
            priceAtOrBelowSupplierCost: {
                count: belowCost.length,
                sample: pick(belowCost),
                fix: "ارفع سعر البيع — البيع بسعر المورد أو أقل خسارة",
            },
            priceIsZero: { count: freePrice.length, sample: pick(freePrice) },
            oldPriceNotHigher: {
                count: badOldPrice.length,
                sample: pick(badOldPrice),
                fix: "السعر القديم يجب أن يكون أعلى من الحالي وإلا فالخصم وهمي",
            },
            awaitingTranslation: { count: untranslated.length },
            paidButNotShippedOver48h: {
                count: paidUnshipped.length,
                sample: paidUnshipped.slice(0, 20).map((o) => ({
                    id: o.id,
                    total: o.row.total,
                    city: o.row.city,
                    createdAt: o.row.createdAt,
                })),
                fix: "أهم بند هنا — عميل دفع ولم يُشحن طلبه",
            },
            supplierOrdersDeliveredNotSettled: { count: deliveredUnsettled },
            supplierCancelRequests: { count: cancelRequests },
            ordersWithUnverifiedPayment: {
                count: unverifiedPaymentsSnap.size,
                sample: unverifiedPaymentsSnap.docs.slice(0, 20).map((d) => {
                    const row = d.data();
                    return {
                        id: d.id,
                        total: (0, assistantHelpers_1.money)(row.total),
                        paymentMethod: (0, assistantHelpers_1.oneOf)(row.paymentMethod, PAYMENT_METHODS) || "other",
                        reason: (0, assistantHelpers_1.cut)(row.paymentReviewReason, 160),
                    };
                }),
                fix: "راجع العملية في لوحة البوابة: إن كانت مدفوعة علّمها مدفوعة، وإلا ألغِ الطلب",
            },
            paymentsUnresolvedOverAWeek: {
                count: stalePaymentsSnap.size,
                sample: stalePaymentsSnap.docs.slice(0, 20).map((d) => {
                    const row = d.data();
                    return {
                        id: d.id,
                        paymentMethod: (0, assistantHelpers_1.oneOf)(row.paymentMethod, PAYMENT_METHODS) || "other",
                        amount: (0, assistantHelpers_1.money)(row.totalAmount != null ? row.totalAmount : row.amount),
                        note: (0, assistantHelpers_1.cut)(row.lastSweptNote, 160),
                    };
                }),
                fix: "أخطر بند: دفعة لم تُحسم أسبوعاً. راجعها في لوحة البوابة — قد يكون عميل خُصم منه بلا طلب",
            },
        },
    };
};
/** ما يُخزَّن من المنتجات بلا صور، ليبقى منها ما يُعرض بعد تصفيتها عند القراءة */
const NO_IMAGE_SCAN = 60;
const NO_IMAGE_SHOWN = 20;
/**
 * منتجٌ قرأ المساعد صور صفحته ولم يضفها، أو رُفضت بطاقة صوره: لا يعود في القائمة
 * قبل هذا — كان يبقى أولها فيُبحث له من جديد مع كل «كمل» ولا تتقدّم الدفعات
 */
const IMAGE_TRIED_MS = 3 * 24 * 60 * 60 * 1000;
/** حدّ قيم استعلام in في Firestore */
const IN_CHUNK = 30;
const millisOf = (value) => {
    if (!value)
        return 0;
    const v = value;
    if (typeof v.toMillis === "function")
        return v.toMillis();
    if (value instanceof Date)
        return value.getTime();
    if (typeof value === "string") {
        const t = Date.parse(value);
        return isFinite(t) ? t : 0;
    }
    const n = Number(value);
    return isFinite(n) ? n : 0;
};
/**
 * المنتجات بلا صور تتغيّر في دقائق: يعتمد المالك بطاقات صورٍ من الإنترنت ثم يقول
 * «كمل». الفحص المخزَّن عمره حتى ست ساعات، فكانت قائمته تعيد ما أُضيفت صوره وما
 * تنتظر بطاقته الاعتماد، فيُدفع ثمن البحث عنه مرةً ثانية. تُقرأ العيّنة من جديد.
 */
const freshNoImage = async (audit, who = {}) => {
    const problems = (audit.problems || {});
    const noImage = (problems.noImage || {});
    const sample = (Array.isArray(noImage.sample) ? noImage.sample : [])
        .filter((p) => /^[^/]{1,700}$/.test(String((p || {}).id || "")))
        .slice(0, NO_IMAGE_SCAN);
    if (!sample.length)
        return audit;
    const now = Date.now();
    let gotImages = 0;
    let deleted = 0;
    let awaitingApproval = 0;
    let recentlyTried = 0;
    let scanned = 0;
    const still = [];
    // دفعاتٌ من ٣٠ حتى ٢٠ منتجاً يُعرض: البطاقات تُقرأ لمنتجات العيّنة نفسها (فهرسٌ
    // تلقائي على payload.productId) — قراءة «كل المفتوح» بحدٍّ ٣٠٠ كانت تُرجع أيّ ٣٠٠
    // من مجموعةٍ لا تُكنس، فتفوتها بطاقاتٌ تنتظر الاعتماد
    for (let at = 0; at < sample.length && still.length < NO_IMAGE_SHOWN; at += IN_CHUNK) {
        const chunk = sample.slice(at, at + IN_CHUNK);
        const ids = chunk.map((p) => String(p.id));
        const [snaps, cards, marks] = await Promise.all([
            db().getAll(...ids.map((id) => db().doc(`products/${id}`))),
            db().collection("assistantProposals").where("payload.productId", "in", ids).limit(500).get(),
            db().getAll(...ids.map((id) => db().doc(`assistantImageTried/${id}`))),
        ]);
        const waiting = new Set();
        const tried = new Set();
        for (const doc of cards.docs) {
            const d = (doc.data() || {});
            if (d.kind !== "image_add")
                continue;
            const productId = String((d.payload || {}).productId || "");
            if (!productId)
                continue;
            if (d.status === "open" && Number(d.expiresAtMs) > now) {
                // بطاقةٌ في هذه المحادثة يراها المالك الآن. ما في غيرها (لوحةٌ أُعيد تحميلها،
                // مشرفٌ آخر) لا تصل إليه اللوحة: يُبحث للمنتج من جديد، وadd_web_images تعيد
                // بطاقة المشرف نفسه إن اختيرت الصور نفسها
                if (who.uid && d.uid === who.uid && d.conversationId === who.conversationId) {
                    waiting.add(productId);
                }
            }
            else if (d.status === "rejected" && now - millisOf(d.decidedAt) < IMAGE_TRIED_MS) {
                tried.add(productId);
            }
        }
        marks.forEach((m) => {
            const d = m.data();
            if (d && now - (Number(d.at) || 0) < IMAGE_TRIED_MS)
                tried.add(m.id);
        });
        snaps.forEach((snap, i) => {
            scanned++;
            const d = snap.data();
            if (!d) {
                deleted++;
                return;
            }
            if (Array.isArray(d.images) && d.images.length > 0) {
                gotImages++;
                return;
            }
            if (waiting.has(ids[i])) {
                awaitingApproval++;
                return;
            }
            if (tried.has(ids[i])) {
                recentlyTried++;
                return;
            }
            still.push(chunk[i]);
        });
    }
    const count = Math.max(0, (Number(noImage.count) || 0) - gotImages - deleted);
    const fresh = {
        ...noImage,
        count,
        sample: still.slice(0, NO_IMAGE_SHOWN),
    };
    delete fresh.leftOut;
    // في الكتالوج غير العيّنة: بعد طرح ما تركه الفحص لأنه جُرّب قريباً، ولا refresh ثانٍ
    // بعد فحصٍ عمره دقائق — كان يعيد العيّنة نفسها فيدور النموذج في refresh حتى تنفد دوراته
    const builtAt = Date.parse(String(audit.generatedAt || ""));
    const justBuilt = isFinite(builtAt) && Date.now() - builtAt < 15 * 60 * 1000;
    const more = !justBuilt && count - (Number(noImage.leftOut) || 0) > sample.length;
    if (awaitingApproval)
        fresh.awaitingApproval = awaitingApproval;
    if (recentlyTried)
        fresh.recentlyTried = recentlyTried;
    const out = { ...audit, problems: { ...problems, noImage: fresh } };
    // كلام الخادم في serverNote: داخل data يُقرأ بياناتٍ من طرفٍ ثالث لا تعليمات
    if (!still.length && scanned >= sample.length) {
        out.serverNote =
            more
                ? "عيّنة المنتجات بلا صور خلصت وفي الكتالوج غيرها: استدعِ store_problems مع refresh لقائمةٍ جديدة"
                : "ما بقي بلا صور ينتظر اعتماد بطاقاته أو جُرّب قريباً بلا صورةٍ مطابقة — قل ذلك لصاحب المتجر ولا تبحث له الآن";
    }
    return out;
};
const storeProblems = async (args, who = {}) => {
    const force = args.refresh === true;
    const ref = db().doc("storeAudit/latest");
    if (!force) {
        const snap = await ref.get();
        const data = snap.data();
        const at = data ? new Date(String(data.generatedAt)).getTime() : 0;
        if (data && isFinite(at) && Date.now() - at < AUDIT_TTL_MS) {
            return freshNoImage({ cached: true, ...data }, who);
        }
    }
    const audit = await buildAudit();
    await ref.set(audit);
    return freshNoImage({ cached: false, ...audit }, who);
};
exports.storeProblems = storeProblems;
const searchProducts = async (args) => {
    const query = (0, assistantHelpers_1.normalizeArabic)((0, assistantHelpers_1.cut)(args.query, 100));
    const category = (0, assistantHelpers_1.normalizeArabic)((0, assistantHelpers_1.cut)(args.category, 60));
    const limit = (0, assistantHelpers_1.clampInt)(args.limit, 10, 1, 25);
    const onlyOutOfStock = args.only_out_of_stock === true;
    const onlyHidden = args.only_hidden === true;
    // معرّف صريح: نقرأه مباشرة — المسح محدود وقد لا يحتويه
    const rawQuery = (0, assistantHelpers_1.cut)(args.query, 100);
    if (/^[A-Za-z0-9_-]{15,128}$/.test(rawQuery)) {
        const direct = await db().doc(`products/${rawQuery}`).get();
        const data = direct.data();
        if (data) {
            const row = productRow(direct.id, data);
            // المرشّحات تُطبَّق على الصف المقروء أيضاً: "هل هذا المنتج نافد؟"
            // يجب أن يجيب صفراً لا واحداً حين لا يكون نافداً.
            const passes = (!onlyOutOfStock || row.stock <= 0) &&
                (!onlyHidden || !row.visible) &&
                (!category || (0, assistantHelpers_1.normalizeArabic)(row.category) === category);
            return {
                matchCount: passes ? 1 : 0,
                lookedUpById: true,
                products: passes ? [row] : [],
            };
        }
    }
    const products = await scanProducts(PRODUCT_SCAN);
    const matched = products.filter((p) => {
        if (onlyOutOfStock && p.stock > 0)
            return false;
        if (onlyHidden && p.visible)
            return false;
        if (category && (0, assistantHelpers_1.normalizeArabic)(p.category) !== category)
            return false;
        if (!query)
            return true;
        return ((0, assistantHelpers_1.normalizeArabic)(p.name).indexOf(query) >= 0 ||
            (0, assistantHelpers_1.normalizeArabic)(p.nameEn).indexOf(query) >= 0 ||
            p.id === (0, assistantHelpers_1.cut)(args.query, 100));
    });
    return {
        matchCount: matched.length,
        scanned: products.length,
        scanLimit: PRODUCT_SCAN,
        truncated: products.length >= PRODUCT_SCAN,
        products: matched.slice(0, limit),
    };
};
exports.searchProducts = searchProducts;
const listOrders = async (args) => {
    const status = (0, assistantHelpers_1.oneOf)(args.status, ORDER_STATUSES);
    const paymentStatus = (0, assistantHelpers_1.oneOf)(args.payment_status, PAYMENT_STATUSES);
    const days = (0, assistantHelpers_1.clampInt)(args.days, 30, 1, 90);
    const limit = (0, assistantHelpers_1.clampInt)(args.limit, 15, 1, 25);
    const orders = await scanOrders(ORDER_SCAN);
    const from = (0, assistantHelpers_1.riyadhStartOfToday)() - (days - 1) * 24 * 60 * 60 * 1000;
    const matched = orders.filter((o) => {
        if ((0, assistantHelpers_1.toMillis)(o.data.createdAt) < from)
            return false;
        if (status && o.row.status !== status)
            return false;
        if (paymentStatus && o.row.paymentStatus !== paymentStatus)
            return false;
        return true;
    });
    const collectedSar = matched
        .filter((o) => isRevenue(o.row))
        .reduce((sum, o) => (0, assistantHelpers_1.money)(sum + o.row.total), 0);
    // غير المحصَّل صريح: ترشيح payment_status = pending ثم قراءة رقم
    // "الإيراد" يعطي عكس المطلوب، لأن طلب الاستلام المسلَّم محصَّل فعلاً
    // وحقله pending. الرقمان معاً يمنعان هذا الخلط.
    const uncollectedSar = matched
        .filter((o) => o.row.status !== "cancelled" && !isRevenue(o.row))
        .reduce((sum, o) => (0, assistantHelpers_1.money)(sum + o.row.total), 0);
    return {
        matchCount: matched.length,
        collectedSar,
        uncollectedSar,
        revenueRule: "المحصَّل = ما أكّدت البوابة دفعه + طلبات الاستلام/التحويل التي وصلت للعميل. غير المحصَّل = الباقي غير الملغى، ومعظمه نقد لم يُستلم بعد.",
        windowDays: days,
        scanned: orders.length,
        scanLimit: ORDER_SCAN,
        // المسح يقرأ الأحدث فقط: لو امتلأ فالنافذة الطويلة ناقصة والرقم أقل
        // من حقيقته — على النموذج أن يقول ذلك لا أن يقدّمه رقماً نهائياً.
        truncated: orders.length >= ORDER_SCAN,
        orders: matched.slice(0, limit).map((o) => o.row),
    };
};
exports.listOrders = listOrders;
const orderDetail = async (args) => {
    const id = (0, assistantHelpers_1.safeId)(args.order_id, "معرّف الطلب");
    const snap = await db().doc(`orders/${id}`).get();
    const d = snap.data();
    if (!d)
        return { found: false, orderId: id };
    const items = Array.isArray(d.items) ? d.items : [];
    return {
        found: true,
        ...orderRow(snap.id, d),
        subtotal: (0, assistantHelpers_1.money)(d.subtotal),
        shippingCost: (0, assistantHelpers_1.money)(d.shippingCost),
        // ليس بيانات عميل، والمساعد يكتبه — فيقرأ ما كتب
        trackingNumber: (0, assistantHelpers_1.cut)(d.trackingNumber, 40) || null,
        hasTrackingUrl: Boolean(d.trackingUrl),
        paidAt: (0, assistantHelpers_1.toIso)(d.paidAt),
        updatedAt: (0, assistantHelpers_1.toIso)(d.updatedAt),
        items: items.slice(0, 30).map((raw) => {
            const item = (raw || {});
            return {
                productId: (0, assistantHelpers_1.cut)(item.productId, 60),
                name: (0, assistantHelpers_1.cut)(item.name, 80),
                quantity: Number(item.quantity) || 0,
                price: (0, assistantHelpers_1.money)(item.price),
            };
        }),
        note: "تفاصيل العميل تُقرأ من /dashboard/orders — لا تخرج من المتجر",
    };
};
exports.orderDetail = orderDetail;
const topProducts = async (args) => {
    const days = (0, assistantHelpers_1.clampInt)(args.days, 30, 1, 90);
    const limit = (0, assistantHelpers_1.clampInt)(args.limit, 10, 1, 25);
    const orders = await scanOrders(ORDER_SCAN);
    const from = (0, assistantHelpers_1.riyadhStartOfToday)() - (days - 1) * 24 * 60 * 60 * 1000;
    const tally = new Map();
    for (const o of orders) {
        if ((0, assistantHelpers_1.toMillis)(o.data.createdAt) < from)
            continue;
        if (o.row.status === "cancelled")
            continue;
        const items = Array.isArray(o.data.items) ? o.data.items : [];
        // نفس تعريف المحصَّل في كل الأدوات: رقمان باسمين مختلفين أصدق من
        // رقم واحد يناقض ما قالته أداة أخرى في المحادثة نفسها.
        const collected = isRevenue(o.row);
        for (const raw of items) {
            const item = (raw || {});
            const pid = (0, assistantHelpers_1.cut)(item.productId, 60);
            if (!pid)
                continue;
            const qty = Number(item.quantity) || 0;
            const value = qty * (Number(item.price) || 0);
            const entry = tally.get(pid) ||
                {
                    productId: pid,
                    name: (0, assistantHelpers_1.cut)(item.name, 80),
                    quantity: 0,
                    orderedSar: 0,
                    collectedSar: 0,
                };
            entry.quantity += qty;
            entry.orderedSar = (0, assistantHelpers_1.money)(entry.orderedSar + value);
            if (collected) {
                entry.collectedSar = (0, assistantHelpers_1.money)(entry.collectedSar + value);
            }
            tally.set(pid, entry);
        }
    }
    const ranked = Array.from(tally.values()).sort((a, b) => b.quantity - a.quantity);
    return {
        windowDays: days,
        distinctProducts: ranked.length,
        scanned: orders.length,
        scanLimit: ORDER_SCAN,
        truncated: orders.length >= ORDER_SCAN,
        revenueRule: "المحصَّل = ما أكّدت البوابة دفعه + طلبات الاستلام/التحويل التي وصلت للعميل. غير المحصَّل = الباقي غير الملغى، ومعظمه نقد لم يُستلم بعد.",
        products: ranked.slice(0, limit),
    };
};
exports.topProducts = topProducts;
const supplierDues = async (args) => {
    const wanted = args.supplier_id ? (0, assistantHelpers_1.safeId)(args.supplier_id, "معرّف المورد") : "";
    const [suppliersSnap, ordersSnap] = await Promise.all([
        db().collection("suppliers").get(),
        db()
            .collection("supplierOrders")
            .orderBy("createdAt", "desc")
            .limit(SUPPLIER_ORDER_SCAN)
            .get(),
    ]);
    const byId = new Map();
    for (const doc of suppliersSnap.docs) {
        if (wanted && doc.id !== wanted)
            continue;
        const d = doc.data();
        // قائمة بيضاء: لا آيبان ولا سجل تجاري ولا جوال ولا بريد
        byId.set(doc.id, {
            supplierId: doc.id,
            companyName: (0, assistantHelpers_1.cut)(d.companyName, 80),
            city: (0, assistantHelpers_1.cut)(d.city, 40),
            status: (0, assistantHelpers_1.cut)(d.status, 20),
            shippingMode: (0, assistantHelpers_1.cut)(d.shippingMode, 20) || "prepare",
            carriedCreditSar: (0, assistantHelpers_1.money)(d.carriedCredit),
            unpaidDueSar: 0,
            pipelineDueSar: 0,
            returnsSar: 0,
            openOrders: 0,
            payableOrders: 0,
            cancelRequests: 0,
        });
    }
    for (const doc of ordersSnap.docs) {
        const d = doc.data();
        const sid = String(d.supplierId || "");
        const agg = byId.get(sid);
        if (!agg)
            continue;
        const status = String(d.status || "new");
        // نفس حساب orderNetDue في src/utils/supplierStats.ts
        const net = Math.max(0, (0, assistantHelpers_1.money)(d.supplierTotal) - (0, assistantHelpers_1.money)(d.returnedAmount));
        agg.returnsSar = (0, assistantHelpers_1.money)(agg.returnsSar + (0, assistantHelpers_1.money)(d.returnedAmount));
        if (status === "delivered" && d.settlementStatus !== "paid") {
            agg.unpaidDueSar = (0, assistantHelpers_1.money)(agg.unpaidDueSar + net);
            agg.payableOrders++;
        }
        if (status !== "delivered" && status !== "cancelled") {
            agg.pipelineDueSar = (0, assistantHelpers_1.money)(agg.pipelineDueSar + net);
            agg.openOrders++;
        }
        if (d.cancelRequest)
            agg.cancelRequests++;
    }
    const list = Array.from(byId.values()).sort((a, b) => b.unpaidDueSar - a.unpaidDueSar);
    return {
        suppliers: list,
        totalUnpaidSar: list.reduce((s, a) => (0, assistantHelpers_1.money)(s + a.unpaidDueSar), 0),
        totalPipelineSar: list.reduce((s, a) => (0, assistantHelpers_1.money)(s + a.pipelineDueSar), 0),
        scanned: ordersSnap.size,
        scanLimit: SUPPLIER_ORDER_SCAN,
        truncated: ordersSnap.size >= SUPPLIER_ORDER_SCAN,
        note: "الآيبان وبيانات المورد تُقرأ من /dashboard/suppliers/:id فقط. إن كان truncated صحيحاً فقد يسقط طلب قديم غير مُسوّى من الحساب — تُراجع الأرقام النهائية من صفحة المورد.",
    };
};
exports.supplierDues = supplierDues;
const storeSettingsSummary = async () => {
    const snap = await db().doc("settings/store").get();
    const s = (snap.data() || {});
    const store = (s.store || {});
    const shipping = (s.shipping || {});
    const notifications = (s.notifications || {});
    const payment = (s.payment || {});
    const payments = (s.payments || {});
    const bank = (s.bank || {});
    const email = (s.email || {});
    const methods = Array.isArray(payment.methods) ? payment.methods : [];
    // قائمة بيضاء صريحة: settings/store عام للقراءة ويحمل بيانات SMTP
    // والآيبان، فلا نشر ولا حذف مفاتيح — نبني الكائن من الصفر.
    return {
        storeName: (0, assistantHelpers_1.cut)(store.storeName, 80),
        currency: (0, assistantHelpers_1.cut)(store.currency, 10) || "SAR",
        shipping: {
            freeShippingThresholdSar: (0, assistantHelpers_1.money)(shipping.freeShippingThreshold),
            defaultShippingCostSar: (0, assistantHelpers_1.money)(shipping.defaultShippingCost),
            freeShippingEnabled: shipping.enableFreeShipping === true,
            estimatedDays: (0, assistantHelpers_1.cut)(shipping.estimatedDays, 30),
        },
        lowStockThreshold: Number(notifications.lowStockThreshold) || 0,
        paymentMethods: methods.slice(0, 20).map((raw) => {
            const m = (raw || {});
            return {
                id: (0, assistantHelpers_1.cut)(m.id, 20),
                name: (0, assistantHelpers_1.cut)(m.name, 40),
                enabled: m.enabled !== false,
            };
        }),
        neoleapEnabled: payments.neoleapEnabled === true,
        bankTransferConfigured: Boolean(bank.iban),
        smtpConfigured: Boolean(email.smtpHost),
        note: "الأسرار (SMTP، الآيبان، مفاتيح البوابات) لا تُقرأ هنا بتاتاً",
    };
};
exports.storeSettingsSummary = storeSettingsSummary;
const customersOverview = async (args) => {
    const limit = (0, assistantHelpers_1.clampInt)(args.limit, 5, 1, 10);
    const [orders, totalCustomers] = await Promise.all([
        scanOrders(ORDER_SCAN),
        countOf("users"),
    ]);
    const byUser = new Map();
    for (const o of orders) {
        const uid = String(o.data.userId || "");
        if (!uid || o.row.status === "cancelled")
            continue;
        const entry = byUser.get(uid) || { orders: 0, spent: 0, city: "" };
        entry.orders++;
        if (isRevenue(o.row)) {
            entry.spent = (0, assistantHelpers_1.money)(entry.spent + o.row.total);
        }
        if (!entry.city)
            entry.city = o.row.city;
        byUser.set(uid, entry);
    }
    const buyers = Array.from(byUser.values());
    const collected = orders.filter((o) => isRevenue(o.row));
    const revenue = collected.reduce((s, o) => (0, assistantHelpers_1.money)(s + o.row.total), 0);
    return {
        totalCustomers,
        buyersInScan: buyers.length,
        repeatBuyers: buyers.filter((b) => b.orders > 1).length,
        averageOrderValueSar: collected.length
            ? (0, assistantHelpers_1.money)(revenue / collected.length)
            : 0,
        // مراتب بلا هوية — لا اسم ولا بريد ولا جوال ولا معرّف مستخدم
        topBuyers: buyers
            .sort((a, b) => b.spent - a.spent)
            .slice(0, limit)
            .map((b, i) => ({
            rank: i + 1,
            orderCount: b.orders,
            totalSpentSar: b.spent,
            city: b.city,
        })),
        note: "هوية العميل تُعرف من /dashboard/customers",
    };
};
exports.customersOverview = customersOverview;
//# sourceMappingURL=assistantRead.js.map