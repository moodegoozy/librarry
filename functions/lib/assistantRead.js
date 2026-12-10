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
/** سقف مسح الطلبات: نقرأ الأحدث ونرشّح في الذاكرة بدل فهارس مركّبة */
const ORDER_SCAN = 400;
const PRODUCT_SCAN = 1500;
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
/** الإيراد يحتسب المدفوع غير الملغى فقط */
const isRevenue = (row) => row.paymentStatus === "paid" && row.status !== "cancelled";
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
    const unpaid = orders.filter((o) => o.row.paymentStatus !== "paid" && o.row.status !== "cancelled").length;
    return {
        scannedOrders: orders.length,
        scanLimit: ORDER_SCAN,
        productCount,
        customerCount,
        openOrders: { pending, processing, unpaid },
        totals,
        last14Days: series,
        timezone: "Asia/Riyadh",
        currency: "SAR",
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
    const [products, orders, categoriesSnap, supplierOrdersSnap] = await Promise.all([
        scanProducts(PRODUCT_SCAN),
        scanOrders(ORDER_SCAN),
        db().collection("categories").get(),
        db()
            .collection("supplierOrders")
            .orderBy("createdAt", "desc")
            .limit(SUPPLIER_ORDER_SCAN)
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
    const pick = (rows) => rows.slice(0, 20).map((p) => ({ id: p.id, name: p.name || p.nameEn }));
    const visibleOutOfStock = products.filter((p) => p.visible && p.stock <= 0);
    const noImage = products.filter((p) => p.images === 0);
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
    return {
        generatedAt: new Date().toISOString(),
        scanned: { products: products.length, orders: orders.length },
        problems: {
            visibleButOutOfStock: {
                count: visibleOutOfStock.length,
                sample: pick(visibleOutOfStock),
                fix: "اخفِ المنتج أو حدّث مخزونه",
            },
            noImage: {
                count: noImage.length,
                sample: pick(noImage),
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
        },
    };
};
const storeProblems = async (args) => {
    const force = args.refresh === true;
    const ref = db().doc("storeAudit/latest");
    if (!force) {
        const snap = await ref.get();
        const data = snap.data();
        const at = data ? new Date(String(data.generatedAt)).getTime() : 0;
        if (data && isFinite(at) && Date.now() - at < AUDIT_TTL_MS) {
            return { cached: true, ...data };
        }
    }
    const audit = await buildAudit();
    await ref.set(audit);
    return { cached: false, ...audit };
};
exports.storeProblems = storeProblems;
const searchProducts = async (args) => {
    const query = (0, assistantHelpers_1.normalizeArabic)((0, assistantHelpers_1.cut)(args.query, 100));
    const category = (0, assistantHelpers_1.normalizeArabic)((0, assistantHelpers_1.cut)(args.category, 60));
    const limit = (0, assistantHelpers_1.clampInt)(args.limit, 10, 1, 25);
    const onlyOutOfStock = args.only_out_of_stock === true;
    const onlyHidden = args.only_hidden === true;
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
    const revenue = matched
        .filter((o) => isRevenue(o.row))
        .reduce((sum, o) => (0, assistantHelpers_1.money)(sum + o.row.total), 0);
    return {
        matchCount: matched.length,
        revenueSar: revenue,
        windowDays: days,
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
        for (const raw of items) {
            const item = (raw || {});
            const pid = (0, assistantHelpers_1.cut)(item.productId, 60);
            if (!pid)
                continue;
            const qty = Number(item.quantity) || 0;
            const entry = tally.get(pid) ||
                { productId: pid, name: (0, assistantHelpers_1.cut)(item.name, 80), quantity: 0, revenueSar: 0 };
            entry.quantity += qty;
            entry.revenueSar = (0, assistantHelpers_1.money)(entry.revenueSar + qty * (Number(item.price) || 0));
            tally.set(pid, entry);
        }
    }
    const ranked = Array.from(tally.values()).sort((a, b) => b.quantity - a.quantity);
    return { windowDays: days, distinctProducts: ranked.length, products: ranked.slice(0, limit) };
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
        note: "الآيبان وبيانات المورد تُقرأ من /dashboard/suppliers/:id فقط",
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
        if (o.row.paymentStatus === "paid") {
            entry.spent = (0, assistantHelpers_1.money)(entry.spent + o.row.total);
        }
        if (!entry.city)
            entry.city = o.row.city;
        byUser.set(uid, entry);
    }
    const buyers = Array.from(byUser.values());
    const paidOrders = orders.filter((o) => isRevenue(o.row));
    const revenue = paidOrders.reduce((s, o) => (0, assistantHelpers_1.money)(s + o.row.total), 0);
    return {
        totalCustomers,
        buyersInScan: buyers.length,
        repeatBuyers: buyers.filter((b) => b.orders > 1).length,
        averageOrderValueSar: paidOrders.length
            ? (0, assistantHelpers_1.money)(revenue / paidOrders.length)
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