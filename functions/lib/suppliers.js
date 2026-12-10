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
exports.supplierCreatePayout = exports.supplierDecideCancel = exports.supplierRegisterReturn = exports.onStoreProductStockChanged = exports.onSupplierProductStockChanged = exports.supplierRouteOrder = exports.onSupplierOrderUpdated = exports.supplierRejectProduct = exports.supplierImportProduct = exports.supplierSetStatus = exports.supplierApply = void 0;
exports.shouldRouteToSuppliers = shouldRouteToSuppliers;
exports.routeOrderToSuppliers = routeOrderToSuppliers;
/**
 * بوابة الموردين — الجانب الخادمي.
 *
 * كل ما يمس الصلاحيات أو المال يتم هنا، لا في المتصفح:
 * - ترقية المستخدم إلى دور `supplier` عند الموافقة فقط.
 * - استيراد منتج المورد إلى المتجر بسعر تحدده الإدارة.
 * - توجيه الطلب للمورد وإنشاء نسخته منه.
 * - مزامنة حالة طلب المورد مع الطلب الأصلي.
 */
const functions = __importStar(require("firebase-functions"));
const admin = __importStar(require("firebase-admin"));
const emailService_1 = require("./emailService");
const PORTAL_URL = "https://jaboore.com/supplier";
const db = () => admin.firestore();
async function requireAuth(auth) {
    if (!auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    return auth.uid;
}
async function requireAdmin(auth) {
    var _a;
    const uid = await requireAuth(auth);
    const snap = await db().doc(`users/${uid}`).get();
    if (((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.role) !== "admin") {
        throw new functions.https.HttpsError("permission-denied", "صلاحية الأدمن مطلوبة");
    }
    return uid;
}
const text = (value, max = 200) => String(value !== null && value !== void 0 ? value : "").trim().slice(0, max);
/** المال بهللتين — يمنع تراكم فروق الفاصلة العائمة في المستحقات */
const money = (value) => Math.round((Number(value) || 0) * 100) / 100;
// ==================== التقديم كمورد ====================
/**
 * ينشئ طلب انضمام بحالة `pending`. لا يغيّر دور المستخدم — البوابة تبقى
 * مقفلة حتى توافق الإدارة. إعادة التقديم مسموحة بعد الرفض فقط.
 */
exports.supplierApply = functions.https.onCall(async (data, context) => {
    var _a, _b, _c, _d, _e, _f;
    const uid = await requireAuth((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const companyName = text(data === null || data === void 0 ? void 0 : data.companyName);
    const ownerName = text(data === null || data === void 0 ? void 0 : data.ownerName);
    const phone = text(data === null || data === void 0 ? void 0 : data.phone, 20);
    if (!companyName || !ownerName || !phone) {
        throw new functions.https.HttpsError("invalid-argument", "الاسم التجاري واسم المسؤول ورقم الجوال مطلوبة");
    }
    const ref = db().doc(`suppliers/${uid}`);
    const existing = await ref.get();
    const status = (_b = existing.data()) === null || _b === void 0 ? void 0 : _b.status;
    if (existing.exists && status !== "rejected") {
        throw new functions.https.HttpsError("already-exists", status === "approved"
            ? "حسابك كمورد مفعّل بالفعل"
            : "طلبك قيد المراجعة");
    }
    const userSnap = await db().doc(`users/${uid}`).get();
    await ref.set({
        companyName,
        ownerName,
        phone,
        city: text(data === null || data === void 0 ? void 0 : data.city, 80),
        commercialRegistration: text(data === null || data === void 0 ? void 0 : data.commercialRegistration, 40),
        email: ((_c = userSnap.data()) === null || _c === void 0 ? void 0 : _c.email) || ((_e = (_d = context.auth) === null || _d === void 0 ? void 0 : _d.token) === null || _e === void 0 ? void 0 : _e.email) || "",
        status: "pending",
        shippingMode: "prepare",
        rejectionReason: "",
        createdAt: ((_f = existing.data()) === null || _f === void 0 ? void 0 : _f.createdAt) ||
            admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    return { status: "pending" };
});
// ==================== الموافقة وتغيير الحالة ====================
/**
 * الموافقة ترفع الدور إلى `supplier`، وأي حالة أخرى تُعيده `customer`
 * فينغلق باب البوابة فوراً على الموقوف أو المرفوض.
 */
exports.supplierSetStatus = functions.https.onCall(async (data, context) => {
    var _a;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const supplierId = text(data === null || data === void 0 ? void 0 : data.supplierId, 128);
    const status = text(data === null || data === void 0 ? void 0 : data.status, 20);
    if (!supplierId || !["approved", "suspended", "rejected", "pending"].includes(status)) {
        throw new functions.https.HttpsError("invalid-argument", "معرّف المورد أو الحالة غير صالحة");
    }
    const supplierRef = db().doc(`suppliers/${supplierId}`);
    const supplierSnap = await supplierRef.get();
    const supplier = supplierSnap.data();
    if (!supplier) {
        throw new functions.https.HttpsError("not-found", "المورد غير موجود");
    }
    await supplierRef.set({
        status,
        rejectionReason: status === "rejected" ? text(data === null || data === void 0 ? void 0 : data.rejectionReason, 500) : "",
        approvedAt: status === "approved"
            ? admin.firestore.FieldValue.serverTimestamp()
            : admin.firestore.FieldValue.delete(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    await db()
        .doc(`users/${supplierId}`)
        .set({
        role: status === "approved" ? "supplier" : "customer",
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    // المورد لا يجلس في البوابة ينتظر — يُبلّغ بالقرار في بريده
    if (supplier.email) {
        try {
            await (0, emailService_1.sendSupplierAccountStatusEmail)({
                to: supplier.email,
                supplierName: supplier.companyName || supplier.ownerName || "المورد",
                status: status,
                reason: text(data === null || data === void 0 ? void 0 : data.rejectionReason, 500),
                portalUrl: PORTAL_URL,
            });
        }
        catch (error) {
            console.error(`فشل إشعار المورد ${supplierId} بحالة حسابه:`, error);
        }
    }
    return { ok: true, status };
});
// ==================== استيراد منتج المورد للمتجر ====================
exports.supplierImportProduct = functions.https.onCall(async (data, context) => {
    var _a;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const supplierProductId = text(data === null || data === void 0 ? void 0 : data.supplierProductId, 128);
    const storePrice = Number(data === null || data === void 0 ? void 0 : data.storePrice);
    if (!supplierProductId || !isFinite(storePrice) || storePrice <= 0) {
        throw new functions.https.HttpsError("invalid-argument", "المنتج وسعر البيع مطلوبان");
    }
    const sourceRef = db().doc(`supplierProducts/${supplierProductId}`);
    const sourceSnap = await sourceRef.get();
    const source = sourceSnap.data();
    if (!source) {
        throw new functions.https.HttpsError("not-found", "المنتج غير موجود");
    }
    if (source.status === "imported" && source.storeProductId) {
        throw new functions.https.HttpsError("already-exists", "هذا المنتج مستورد بالفعل");
    }
    const supplierPrice = Number(source.supplierPrice) || 0;
    const productRef = db().collection("products").doc();
    await productRef.set({
        name: source.name || "",
        nameEn: source.nameEn || "",
        description: source.description || "",
        price: storePrice,
        category: text(data === null || data === void 0 ? void 0 : data.category, 120) || source.category || "",
        subcategory: text(data === null || data === void 0 ? void 0 : data.subcategory, 120) || source.subcategory || "",
        images: Array.isArray(source.images) ? source.images : [],
        stock: Number(source.stock) || 0,
        featured: !!(data === null || data === void 0 ? void 0 : data.featured),
        specs: source.specs || {},
        // ربط المنتج بمورده — أساس توجيه الطلب لاحقاً
        isSupplierProduct: true,
        supplierId: source.supplierId,
        supplierName: source.supplierName || "",
        supplierProductId,
        supplierPrice,
        profitMargin: supplierPrice > 0
            ? Math.round(((storePrice - supplierPrice) / supplierPrice) * 100)
            : 0,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await sourceRef.set({
        status: "imported",
        storeProductId: productRef.id,
        storePrice,
        rejectionReason: "",
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    await notifySupplierProductDecision(source.supplierId, {
        productName: source.name || "",
        decision: "imported",
        storePrice,
    });
    return { productId: productRef.id };
});
/** إشعار المورد بقرار المراجعة — فشل البريد لا يُسقط القرار */
async function notifySupplierProductDecision(supplierId, payload) {
    if (!supplierId)
        return;
    try {
        const snap = await db().doc(`suppliers/${supplierId}`).get();
        const supplier = snap.data();
        if (!(supplier === null || supplier === void 0 ? void 0 : supplier.email))
            return;
        await (0, emailService_1.sendSupplierProductDecisionEmail)({
            to: supplier.email,
            supplierName: supplier.companyName || supplier.ownerName || "المورد",
            productName: payload.productName,
            decision: payload.decision,
            storePrice: payload.storePrice,
            reason: payload.reason,
            portalUrl: PORTAL_URL,
        });
    }
    catch (error) {
        console.error(`فشل إشعار المورد ${supplierId} بقرار المنتج:`, error);
    }
}
/**
 * رفض منتج مورد. يمر بالخادم لا بالمتصفح حتى يصل المورد إشعار بالسبب
 * مباشرة بدل أن يكتشف الرفض بنفسه في البوابة.
 */
exports.supplierRejectProduct = functions.https.onCall(async (data, context) => {
    var _a;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const supplierProductId = text(data === null || data === void 0 ? void 0 : data.supplierProductId, 128);
    const reason = text(data === null || data === void 0 ? void 0 : data.reason, 500);
    if (!supplierProductId || !reason) {
        throw new functions.https.HttpsError("invalid-argument", "المنتج وسبب الرفض مطلوبان");
    }
    const ref = db().doc(`supplierProducts/${supplierProductId}`);
    const snap = await ref.get();
    const product = snap.data();
    if (!product) {
        throw new functions.https.HttpsError("not-found", "المنتج غير موجود");
    }
    if (product.status === "imported") {
        throw new functions.https.HttpsError("failed-precondition", "المنتج معروض في المتجر — احذفه من المنتجات أولاً");
    }
    await ref.set({
        status: "rejected",
        rejectionReason: reason,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    await notifySupplierProductDecision(product.supplierId, {
        productName: product.name || "",
        decision: "rejected",
        reason,
    });
    return { ok: true };
});
// ==================== توجيه الطلب للموردين ====================
/**
 * هل يُرسل هذا الطلب للمورد الآن؟ الدفع عند الاستلام يُرسل فوراً، وبقية
 * الطرق تنتظر تأكيد الدفع حتى لا يجهّز المورد طلباً لم يُدفع.
 */
function shouldRouteToSuppliers(order) {
    if ((order === null || order === void 0 ? void 0 : order.status) === "cancelled")
        return false;
    const method = String((order === null || order === void 0 ? void 0 : order.paymentMethod) || "cash");
    if (method === "cash")
        return true;
    return (order === null || order === void 0 ? void 0 : order.paymentStatus) === "paid";
}
/**
 * ينشئ نسخة طلب لكل مورد في الطلب. المعرّف `${orderId}_${supplierId}`
 * ثابت، فإعادة التنفيذ (دفع ثم تحديث مثلاً) لا تُكرّر الطلب.
 */
async function routeOrderToSuppliers(orderId, order) {
    var _a, _b, _c, _d, _e;
    const items = Array.isArray(order === null || order === void 0 ? void 0 : order.items) ? order.items : [];
    if (items.length === 0)
        return [];
    // تجميع أصناف كل مورد من بيانات المنتجات
    const bySupplier = new Map();
    for (const item of items) {
        if (!(item === null || item === void 0 ? void 0 : item.productId))
            continue;
        const productSnap = await db().doc(`products/${item.productId}`).get();
        const product = productSnap.data();
        if (!(product === null || product === void 0 ? void 0 : product.isSupplierProduct) || !(product === null || product === void 0 ? void 0 : product.supplierId))
            continue;
        const quantity = Number(item.quantity) || 0;
        if (quantity <= 0)
            continue;
        const supplierPrice = Number(product.supplierPrice) || 0;
        const entry = bySupplier.get(product.supplierId) || { items: [], total: 0 };
        entry.items.push({
            productId: item.productId,
            supplierProductId: product.supplierProductId || "",
            name: product.name || item.name || item.productName || "",
            image: Array.isArray(product.images) ? product.images[0] || "" : "",
            quantity,
            supplierPrice,
            lineTotal: supplierPrice * quantity,
            ...(item.selectedVariants
                ? { selectedVariants: item.selectedVariants }
                : {}),
        });
        entry.total += supplierPrice * quantity;
        bySupplier.set(product.supplierId, entry);
    }
    if (bySupplier.size === 0)
        return [];
    const created = [];
    for (const [supplierId, entry] of bySupplier) {
        const supplierOrderId = `${orderId}_${supplierId}`;
        const ref = db().doc(`supplierOrders/${supplierOrderId}`);
        if ((await ref.get()).exists) {
            created.push(supplierOrderId);
            continue; // أُرسل سابقاً
        }
        const supplierSnap = await db().doc(`suppliers/${supplierId}`).get();
        const supplier = supplierSnap.data();
        const shippingMode = (supplier === null || supplier === void 0 ? void 0 : supplier.shippingMode) === "direct" ? "direct" : "prepare";
        // بيانات العميل لا تُكتب أصلاً لمورد لا يشحن بنفسه
        const customer = shippingMode === "direct"
            ? {
                name: order.customer || "",
                phone: order.phone || "",
                city: ((_a = order.address) === null || _a === void 0 ? void 0 : _a.city) || "",
                district: ((_b = order.address) === null || _b === void 0 ? void 0 : _b.district) || "",
                street: ((_c = order.address) === null || _c === void 0 ? void 0 : _c.street) || "",
                building: ((_d = order.address) === null || _d === void 0 ? void 0 : _d.building) || "",
                nationalAddress: ((_e = order.address) === null || _e === void 0 ? void 0 : _e.nationalAddress) || "",
                notes: order.notes || "",
            }
            : null;
        await ref.set({
            orderId,
            supplierId,
            supplierName: (supplier === null || supplier === void 0 ? void 0 : supplier.companyName) || "",
            items: entry.items,
            supplierTotal: entry.total,
            status: "new",
            // المستحق لا يُصرف إلا بتسوية — يبدأ غير مدفوع دائماً
            settlementStatus: "unpaid",
            returnedAmount: 0,
            shippingMode,
            ...(customer ? { customer } : {}),
            paymentMethod: order.paymentMethod || "cash",
            paymentStatus: order.paymentStatus || "pending",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        created.push(supplierOrderId);
        // الإيميل تحسين لا شرط — فشله لا يمنع وصول الطلب في البوابة
        if (supplier === null || supplier === void 0 ? void 0 : supplier.email) {
            try {
                await (0, emailService_1.sendSupplierNewOrderEmail)({
                    to: supplier.email,
                    supplierName: supplier.companyName || "المورد",
                    supplierOrderId,
                    orderId,
                    items: entry.items,
                    supplierTotal: entry.total,
                    shippingMode,
                    customer: customer || undefined,
                    portalUrl: PORTAL_URL,
                });
            }
            catch (error) {
                console.error(`فشل إشعار المورد ${supplierId} بالطلب ${orderId}:`, error);
            }
        }
    }
    if (created.length > 0) {
        await db().doc(`orders/${orderId}`).set({
            supplierRouted: true,
            supplierOrderIds: created,
            supplierRoutedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    }
    return created;
}
// ==================== مزامنة حالة طلب المورد مع الطلب الأصلي ====================
/** ترتيب الحالات: نأخذ أضعف حالة بين الموردين حتى لا نتقدّم على أبطأهم */
/** ترتيب حالات الطلب الأصلي — لا نكتب حالة أدنى من حالته الحالية */
const ORDER_RANK = {
    pending: 0,
    processing: 1,
    shipped: 2,
    delivered: 3,
    cancelled: 4,
};
const STATUS_RANK = {
    new: 0,
    accepted: 1,
    preparing: 1,
    shipped: 2,
    delivered: 3,
    cancelled: 4,
};
exports.onSupplierOrderUpdated = functions.firestore
    .document("supplierOrders/{supplierOrderId}")
    .onUpdate(async (change) => {
    var _a, _b;
    const before = change.before.data();
    const after = change.after.data();
    // الإلغاء يعيد الكمية للمخزون. بدونها كل طلب ملغى يأكل من الرصيد
    // ويتوقف بيع المنتج وهو متوفر. العلم `restocked` يمنع التكرار.
    if (after.status === "cancelled" &&
        before.status !== "cancelled" &&
        !after.restocked) {
        try {
            const batch = db().batch();
            // ما رُجّع كمرتجع أُعيد للمخزون وقت تسجيله، فلا نعيده مرتين
            const returnedQty = new Map();
            for (const line of (after.returns || [])) {
                if (!(line === null || line === void 0 ? void 0 : line.productId))
                    continue;
                returnedQty.set(line.productId, (returnedQty.get(line.productId) || 0) + (Number(line.quantity) || 0));
            }
            for (const item of (after.items || [])) {
                if (!(item === null || item === void 0 ? void 0 : item.productId))
                    continue;
                /**
                 * الكمية المرتجعة تُستهلك مرة واحدة على كل سطور نفس المنتج.
                 * الطلب قد يحمل سطرين لنفس المعرّف (خيارين مختلفين) لأن السلة
                 * تفصل السطور بالخيارات ولا يدمجها التوجيه — وخصم المرتجع من
                 * كل سطر كان يُنقص المخزون بدل أن يصحّحه.
                 */
                const ordered = Number(item.quantity) || 0;
                const pool = returnedQty.get(item.productId) || 0;
                const already = Math.min(pool, ordered);
                returnedQty.set(item.productId, pool - already);
                const quantity = ordered - already;
                if (quantity <= 0)
                    continue;
                batch.set(db().doc(`products/${item.productId}`), {
                    stock: admin.firestore.FieldValue.increment(quantity),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
            }
            batch.set(change.after.ref, { restocked: true }, { merge: true });
            await batch.commit();
        }
        catch (error) {
            console.error(`فشل إرجاع مخزون الطلب الملغى ${change.after.id}:`, error);
        }
    }
    if (before.status === after.status)
        return;
    const orderId = after.orderId;
    if (!orderId)
        return;
    const siblings = await db()
        .collection("supplierOrders")
        .where("orderId", "==", orderId)
        .get();
    const statuses = siblings.docs.map((d) => d.data().status);
    const active = statuses.filter((s) => s !== "cancelled");
    // كل الموردين ألغوا → الطلب ملغى. غير ذلك نعتمد أبطأ مورد.
    let orderStatus = null;
    if (active.length === 0) {
        orderStatus = "cancelled";
    }
    else {
        const weakest = Math.min(...active.map((s) => { var _a; return (_a = STATUS_RANK[s]) !== null && _a !== void 0 ? _a : 0; }));
        if (weakest >= 3)
            orderStatus = "delivered";
        else if (weakest === 2)
            orderStatus = "shipped";
        else if (weakest === 1)
            orderStatus = "processing";
    }
    const orderRef = db().doc(`orders/${orderId}`);
    const parent = (await orderRef.get()).data();
    if (!parent)
        return;
    /**
     * قيدان على ما يكتبه المورد في الطلب الأصلي:
     * ١) لا يرجّع الحالة للخلف — مورد واحد لا يفتح طلباً ألغته الإدارة
     *    ولا يُنزل «مسلّم» إلى «قيد التنفيذ».
     * ٢) لا يُنهي طلباً مختلطاً — إن كان في الطلب أصناف ليست من موردين
     *    فالتسليم أو الإلغاء الكامل قرار المتجر لا قرارهم.
     */
    if (orderStatus) {
        const currentRank = (_a = ORDER_RANK[String(parent.status)]) !== null && _a !== void 0 ? _a : 0;
        const nextRank = (_b = ORDER_RANK[orderStatus]) !== null && _b !== void 0 ? _b : 0;
        if (nextRank <= currentRank) {
            orderStatus = null;
        }
        else if (orderStatus === "delivered" || orderStatus === "cancelled") {
            const routed = new Set();
            siblings.docs.forEach((doc) => (doc.data().items || []).forEach((item) => {
                if (item === null || item === void 0 ? void 0 : item.productId)
                    routed.add(item.productId);
            }));
            const fullyRouted = (parent.items || []).every((item) => !(item === null || item === void 0 ? void 0 : item.productId) || routed.has(item.productId));
            if (!fullyRouted) {
                console.log(`الطلب ${orderId} فيه أصناف ليست من موردين — تركت حالته للمتجر`);
                orderStatus = null;
            }
        }
    }
    const updates = {
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    if (orderStatus)
        updates.status = orderStatus;
    // رقم التتبع يُنقل للطلب الأصلي ليظهر للعميل في حسابه
    if (after.status === "shipped" && after.trackingNumber) {
        updates.trackingNumber = after.trackingNumber;
        if (after.trackingCompany)
            updates.shippingCompany = after.trackingCompany;
    }
    try {
        await orderRef.set(updates, { merge: true });
        console.log(`زامنت طلب المورد ${change.after.id} مع الطلب ${orderId} (${orderStatus || "بدون تغيير حالة"})`);
    }
    catch (error) {
        console.error(`فشل مزامنة الطلب ${orderId}:`, error);
    }
});
/** إرسال يدوي من لوحة التحكم (طلب قديم أو لم يُوجَّه لأي سبب) */
exports.supplierRouteOrder = functions.https.onCall(async (data, context) => {
    var _a;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const orderId = text(data === null || data === void 0 ? void 0 : data.orderId, 128);
    if (!orderId) {
        throw new functions.https.HttpsError("invalid-argument", "رقم الطلب مطلوب");
    }
    const snap = await db().doc(`orders/${orderId}`).get();
    const order = snap.data();
    if (!order) {
        throw new functions.https.HttpsError("not-found", "الطلب غير موجود");
    }
    const created = await routeOrderToSuppliers(orderId, order);
    return { ok: true, supplierOrderIds: created };
});
// ==================== مزامنة المخزون بين المورد والمتجر ====================
//
// رقمان لنفس القطعة: `supplierProducts.stock` عند المورد و`products.stock`
// في المتجر. بلا مزامنة يرفع المورد كميته ولا يتغيّر شيء في المتجر، ويبيع
// المتجر ولا ينقص رصيد المورد — فيبيع ما لا يملك. المشغّلان أدناه يجعلان
// الرقمين واحداً في الاتجاهين، وكلٌّ يقرأ الهدف أولاً ويخرج إن تساوى
// فلا تتولّد كتابة لا نهائية بينهما.
/** تحديث المورد لمخزونه → مخزون المتجر */
exports.onSupplierProductStockChanged = functions.firestore
    .document("supplierProducts/{supplierProductId}")
    .onUpdate(async (change) => {
    const before = change.before.data();
    const after = change.after.data();
    if ((Number(before.stock) || 0) === (Number(after.stock) || 0))
        return;
    if (after.status !== "imported" || !after.storeProductId)
        return;
    const stock = Math.max(0, Math.floor(Number(after.stock) || 0));
    const target = db().doc(`products/${after.storeProductId}`);
    try {
        const current = (await target.get()).data();
        if (!current || (Number(current.stock) || 0) === stock)
            return;
        await target.set({
            stock,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    }
    catch (error) {
        console.error(`فشل نقل مخزون منتج المورد ${change.after.id} للمتجر:`, error);
    }
});
/** بيع أو تعديل في المتجر → مخزون المورد (ليعرف رصيده الحقيقي) */
exports.onStoreProductStockChanged = functions.firestore
    .document("products/{productId}")
    .onUpdate(async (change) => {
    const before = change.before.data();
    const after = change.after.data();
    if (!after.isSupplierProduct || !after.supplierProductId)
        return;
    if ((Number(before.stock) || 0) === (Number(after.stock) || 0))
        return;
    const stock = Math.max(0, Math.floor(Number(after.stock) || 0));
    const target = db().doc(`supplierProducts/${after.supplierProductId}`);
    try {
        const current = (await target.get()).data();
        if (!current || (Number(current.stock) || 0) === stock)
            return;
        await target.set({
            stock,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    }
    catch (error) {
        console.error(`فشل نقل مخزون المتجر ${change.after.id} لمنتج المورد:`, error);
    }
});
// ==================== المرتجعات ====================
/**
 * تسجيل مرتجع على طلب مورد: يُخصم من مستحقه وتُعاد الكمية للمخزون.
 * إن كان الطلب مدفوعاً سابقاً يُحمَّل الخصم على التسوية القادمة
 * (`carriedCredit`) بدل أن يضيع.
 */
exports.supplierRegisterReturn = functions.https.onCall(async (data, context) => {
    var _a;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const supplierOrderId = text(data === null || data === void 0 ? void 0 : data.supplierOrderId, 200);
    const productId = text(data === null || data === void 0 ? void 0 : data.productId, 128);
    const quantity = Math.floor(Number(data === null || data === void 0 ? void 0 : data.quantity) || 0);
    const reason = text(data === null || data === void 0 ? void 0 : data.reason, 300) || "مرتجع";
    if (!supplierOrderId || !productId || quantity <= 0) {
        throw new functions.https.HttpsError("invalid-argument", "الطلب والصنف والكمية مطلوبة");
    }
    const ref = db().doc(`supplierOrders/${supplierOrderId}`);
    let amount = 0;
    await db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const order = snap.data();
        if (!order) {
            throw new functions.https.HttpsError("not-found", "الطلب غير موجود");
        }
        // الإلغاء أعاد الكميات للمخزون، فمرتجع بعده يعيدها مرة ثانية
        if (order.status === "cancelled") {
            throw new functions.https.HttpsError("failed-precondition", "الطلب ملغى وكمياته رجعت للمخزون — لا يُسجّل عليه مرتجع");
        }
        const items = (order.items || []);
        const item = items.find((i) => i.productId === productId);
        if (!item) {
            throw new functions.https.HttpsError("not-found", "الصنف غير موجود في هذا الطلب");
        }
        const returnedBefore = (order.returns || [])
            .filter((r) => r.productId === productId)
            .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);
        // المجموع على كل السطور: المنتج نفسه قد يتكرر بخيارات مختلفة
        const orderedTotal = items
            .filter((i) => i.productId === productId)
            .reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
        if (returnedBefore + quantity > orderedTotal) {
            throw new functions.https.HttpsError("failed-precondition", `الكمية المرتجعة أكبر من المطلوبة (${orderedTotal})`);
        }
        amount = money((Number(item.supplierPrice) || 0) * quantity);
        tx.set(ref, {
            returns: admin.firestore.FieldValue.arrayUnion({
                productId,
                name: item.name || "",
                quantity,
                amount,
                reason,
                at: admin.firestore.Timestamp.now(),
            }),
            returnedAmount: admin.firestore.FieldValue.increment(amount),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        // الطلب مدفوع: الخصم يُحمل للتسوية القادمة
        if (order.settlementStatus === "paid" && order.supplierId) {
            tx.set(db().doc(`suppliers/${order.supplierId}`), {
                carriedCredit: admin.firestore.FieldValue.increment(amount),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            }, { merge: true });
        }
    });
    // الكمية ترجع لمخزون المتجر، والمزامنة تنقلها لمخزون المورد
    try {
        await db()
            .doc(`products/${productId}`)
            .set({
            stock: admin.firestore.FieldValue.increment(quantity),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    }
    catch (error) {
        console.error(`فشل إرجاع مخزون المرتجع ${productId}:`, error);
    }
    return { ok: true, amount };
});
// ==================== الإلغاء بموافقة الإدارة ====================
/**
 * قرار الإدارة في طلب إلغاء رفعه المورد: الموافقة تلغي الطلب (والمشغّل
 * يعيد المخزون ويزامن الطلب الأصلي)، والرفض يمسح الطلب ويُبقي التجهيز.
 */
exports.supplierDecideCancel = functions.https.onCall(async (data, context) => {
    var _a, _b;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const supplierOrderId = text(data === null || data === void 0 ? void 0 : data.supplierOrderId, 200);
    const approve = (data === null || data === void 0 ? void 0 : data.approve) === true;
    const note = text(data === null || data === void 0 ? void 0 : data.note, 300);
    if (!supplierOrderId) {
        throw new functions.https.HttpsError("invalid-argument", "رقم طلب المورد مطلوب");
    }
    const ref = db().doc(`supplierOrders/${supplierOrderId}`);
    const snap = await ref.get();
    const order = snap.data();
    if (!order) {
        throw new functions.https.HttpsError("not-found", "الطلب غير موجود");
    }
    if (order.status === "delivered" || order.status === "cancelled") {
        throw new functions.https.HttpsError("failed-precondition", "الطلب مغلق — لا يقبل إلغاءً");
    }
    if (approve) {
        await ref.set({
            status: "cancelled",
            cancelledBy: "admin",
            cancelReason: note || ((_b = order.cancelRequest) === null || _b === void 0 ? void 0 : _b.reason) || "أُلغي من إدارة المتجر",
            cancelRequest: admin.firestore.FieldValue.delete(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    }
    else {
        await ref.set({
            cancelRequest: admin.firestore.FieldValue.delete(),
            adminNote: note || "رفضت الإدارة طلب الإلغاء — أكمل التجهيز",
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    }
    return { ok: true, cancelled: approve };
});
// ==================== تسوية المستحقات ====================
/**
 * صرف مستحقات مورد عن مجموعة طلبات مسلّمة: يكتب مستند تسوية واحداً
 * ويعلّم طلباته `paid` في دفعة واحدة، فلا يُصرف طلب مرتين ولا يبقى
 * «المستحق» رقماً يكبر للأبد.
 *
 * الصافي = مجموع الطلبات − مرتجعاتها − رصيد مرتجعات محمول ± تسوية يدوية.
 */
exports.supplierCreatePayout = functions.https.onCall(async (data, context) => {
    var _a;
    const adminUid = await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const supplierId = text(data === null || data === void 0 ? void 0 : data.supplierId, 128);
    const orderIds = Array.isArray(data === null || data === void 0 ? void 0 : data.orderIds)
        ? data.orderIds.map((id) => text(id, 200)).filter(Boolean)
        : [];
    const method = ["bank", "cash", "other"].includes(String(data === null || data === void 0 ? void 0 : data.method))
        ? String(data === null || data === void 0 ? void 0 : data.method)
        : "bank";
    const reference = text(data === null || data === void 0 ? void 0 : data.reference, 120);
    const note = text(data === null || data === void 0 ? void 0 : data.note, 500);
    const adjustment = money(Number(data === null || data === void 0 ? void 0 : data.adjustment) || 0);
    const adjustmentNote = text(data === null || data === void 0 ? void 0 : data.adjustmentNote, 200);
    if (!supplierId || orderIds.length === 0) {
        throw new functions.https.HttpsError("invalid-argument", "المورد والطلبات المشمولة مطلوبة");
    }
    // ٤٠٠ طلب + مستند التسوية + ملف المورد يبقى تحت حد الدفعة (٥٠٠)
    if (orderIds.length > 400) {
        throw new functions.https.HttpsError("invalid-argument", "قسّم التسوية على دفعات أصغر (٤٠٠ طلب كحد أقصى)");
    }
    const supplierRef = db().doc(`suppliers/${supplierId}`);
    const orderRefs = orderIds.map((id) => db().doc(`supplierOrders/${id}`));
    const payoutRef = db().collection("supplierPayouts").doc();
    let gross = 0;
    let returns = 0;
    let usedCredit = 0;
    let net = 0;
    let supplierName = "المورد";
    let supplierEmail = "";
    /**
     * القراءة والتحقق والكتابة كلها في معاملة واحدة.
     *
     * السبب: `batch` لا يحمل شروط قراءة. مديران يصرفان نفس الطلبات في نفس
     * اللحظة كانا يمرّان كلاهما من شرط «مصروف سابقاً» — لأن كلاً منهما قرأ
     * الطلبات قبل أن يكتب الآخر — فتُسجَّل تسويتان لنفس المستحق. والمعاملة
     * تقفل مستند المورد كذلك، فلا يُمحى رصيد مرتجع سُجّل أثناء الصرف،
     * ولا يُخصم الرصيد المحمول مرتين.
     */
    await db().runTransaction(async (tx) => {
        // المعاملة قد تُعاد عند التزاحم: نصفّر المجاميع في كل محاولة
        gross = 0;
        returns = 0;
        const [supplierSnap, ...snaps] = await tx.getAll(supplierRef, ...orderRefs);
        const supplier = supplierSnap.data();
        if (!supplier) {
            throw new functions.https.HttpsError("not-found", "المورد غير موجود");
        }
        supplierName = supplier.companyName || supplier.ownerName || "المورد";
        supplierEmail = supplier.email || "";
        for (const snap of snaps) {
            const order = snap.data();
            if (!order) {
                throw new functions.https.HttpsError("not-found", `طلب غير موجود: ${snap.id}`);
            }
            if (order.supplierId !== supplierId) {
                throw new functions.https.HttpsError("failed-precondition", `الطلب ${snap.id} لا يتبع هذا المورد`);
            }
            if (order.status !== "delivered") {
                throw new functions.https.HttpsError("failed-precondition", `الطلب ${snap.id} غير مسلّم — لا يُصرف قبل التسليم`);
            }
            if (order.settlementStatus === "paid") {
                throw new functions.https.HttpsError("failed-precondition", `الطلب ${snap.id} مصروف في تسوية سابقة`);
            }
            gross = money(gross + (Number(order.supplierTotal) || 0));
            returns = money(returns + (Number(order.returnedAmount) || 0));
        }
        const carried = Math.max(0, money(Number(supplier.carriedCredit) || 0));
        const payable = money(gross - returns + adjustment);
        usedCredit = Math.min(carried, Math.max(payable, 0));
        net = money(payable - usedCredit);
        tx.set(payoutRef, {
            supplierId,
            supplierName: supplier.companyName || "",
            orderIds,
            ordersCount: orderIds.length,
            grossAmount: gross,
            returnsAmount: money(returns + usedCredit),
            adjustment,
            adjustmentNote,
            netAmount: net,
            method,
            reference,
            note,
            iban: supplier.iban || "",
            createdBy: adminUid,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        for (const ref of orderRefs) {
            tx.set(ref, {
                settlementStatus: "paid",
                payoutId: payoutRef.id,
                paidOutAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            }, { merge: true });
        }
        if (usedCredit > 0) {
            // خصم نسبي لا مطلق: مرتجع يُسجّل بالتوازي يرفع الحقل، والكتابة
            // المطلقة من قراءة قديمة كانت تمحوه
            tx.set(supplierRef, {
                carriedCredit: admin.firestore.FieldValue.increment(-usedCredit),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            }, { merge: true });
        }
    });
    // الإشعار خارج المعاملة: إعادة المحاولة لا ترسل بريدين
    if (supplierEmail) {
        try {
            await (0, emailService_1.sendSupplierPayoutEmail)({
                to: supplierEmail,
                supplierName,
                netAmount: net,
                grossAmount: gross,
                returnsAmount: money(returns + usedCredit),
                adjustment,
                ordersCount: orderIds.length,
                method,
                reference,
                portalUrl: PORTAL_URL,
            });
        }
        catch (error) {
            console.error(`فشل إشعار المورد ${supplierId} بالتسوية:`, error);
        }
    }
    return {
        payoutId: payoutRef.id,
        netAmount: net,
        grossAmount: gross,
        returnsAmount: money(returns + usedCredit),
        usedCredit,
    };
});
//# sourceMappingURL=suppliers.js.map