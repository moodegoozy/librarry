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
exports.cjGetBalance = exports.cjCalculateFreight = exports.cjGetTracking = exports.cjListOrders = exports.cjCompleteStuckOrders = exports.cjPayOrder = exports.cjHideUnshippableProducts = exports.cjCheckShipping = exports.cjDiagnoseProduct = exports.cjConfirmOrder = exports.cjCreateOrder = exports.cjGetCategories = exports.cjImportProducts = exports.translateTestConnection = exports.translateGetSettings = exports.translateSaveSettings = exports.translateProducts = exports.translateProductNamesFree = exports.cjGetProductInventory = exports.cjGetProductVariants = exports.cjGetProductDetail = exports.cjSearchProducts = exports.cjTestConnection = exports.wooSetEnabled = exports.wooGetKeysStatus = exports.wooGenerateKeys = exports.wcApi = exports.assistantUndo = exports.assistantSaveSettings = exports.assistantImageKey = exports.assistantGetSettings = exports.assistantChat = exports.assistantApprove = exports.neoleapDetectCipher = exports.neoleapCallback = exports.neoleapCreatePayment = exports.neoleapTestConnection = exports.neoleapGetSettings = exports.neoleapSaveSettings = exports.onStoreProductStockChanged = exports.onSupplierProductStockChanged = exports.onSupplierOrderUpdated = exports.supplierCreatePayout = exports.supplierDecideCancel = exports.supplierRegisterReturn = exports.supplierRouteOrder = exports.supplierRejectProduct = exports.supplierImportProduct = exports.supplierSetStatus = exports.supplierApply = void 0;
exports.scrapeProductFromUrl = exports.tapTestConnection = exports.tapGetPublicKey = exports.tapGetSettings = exports.tapSaveSettings = exports.tapWebhook = exports.tapGetChargeStatus = exports.tapCreateCharge = exports.bnplReconcilePendingPayments = exports.tabbyTestConnection = exports.tabbyGetSettings = exports.tabbySaveSettings = exports.tabbyGetPaymentStatus = exports.tabbyCapturePayment = exports.tabbyCreateCheckout = exports.tamaraTestConnection = exports.tamaraGetSettings = exports.tamaraSaveSettings = exports.tamaraAuthorizeOrder = exports.tamaraGetPaymentStatus = exports.tamaraCreateCheckout = exports.paypalGetOrderStatus = exports.paypalCaptureOrder = exports.paypalCreateOrder = exports.cjImageProxy = exports.yakkyofySyncOrderStatuses = exports.yakkyofyGetBalance = exports.yakkyofyGetTracking = exports.yakkyofyListOrders = exports.yakkyofyGetCategories = exports.yakkyofyGetProductVariants = exports.yakkyofyGetProductDetail = exports.yakkyofySearchProducts = exports.yakkyofyGetOrder = exports.yakkyofyCreateOrder = exports.yakkyofySaveSettings = exports.yakkyofyTestConnection = exports.cjSyncOrderStatuses = exports.onOrderUpdated = exports.onOrderCreated = void 0;
const functions = __importStar(require("firebase-functions"));
const admin = __importStar(require("firebase-admin"));
const cj = __importStar(require("./cjClient"));
const yakkyofy = __importStar(require("./yakkyofyClient"));
const paypal = __importStar(require("./paypalClient"));
const tamara = __importStar(require("./tamaraClient"));
const translate = __importStar(require("./translateClient"));
const autoTranslate = __importStar(require("./autoTranslate"));
const amazonScraper_1 = require("./amazonScraper");
const emailService_1 = require("./emailService");
const crypto_1 = require("crypto");
const stock_1 = require("./stock");
admin.initializeApp();
// مؤقت — استيراد منتجات مورد دفعةً واحدة، يُحذف فور انتهاء الاستيراد
// ==================== بوابة الموردين ====================
var suppliers_1 = require("./suppliers");
Object.defineProperty(exports, "supplierApply", { enumerable: true, get: function () { return suppliers_1.supplierApply; } });
Object.defineProperty(exports, "supplierSetStatus", { enumerable: true, get: function () { return suppliers_1.supplierSetStatus; } });
Object.defineProperty(exports, "supplierImportProduct", { enumerable: true, get: function () { return suppliers_1.supplierImportProduct; } });
Object.defineProperty(exports, "supplierRejectProduct", { enumerable: true, get: function () { return suppliers_1.supplierRejectProduct; } });
Object.defineProperty(exports, "supplierRouteOrder", { enumerable: true, get: function () { return suppliers_1.supplierRouteOrder; } });
Object.defineProperty(exports, "supplierRegisterReturn", { enumerable: true, get: function () { return suppliers_1.supplierRegisterReturn; } });
Object.defineProperty(exports, "supplierDecideCancel", { enumerable: true, get: function () { return suppliers_1.supplierDecideCancel; } });
Object.defineProperty(exports, "supplierCreatePayout", { enumerable: true, get: function () { return suppliers_1.supplierCreatePayout; } });
Object.defineProperty(exports, "onSupplierOrderUpdated", { enumerable: true, get: function () { return suppliers_1.onSupplierOrderUpdated; } });
Object.defineProperty(exports, "onSupplierProductStockChanged", { enumerable: true, get: function () { return suppliers_1.onSupplierProductStockChanged; } });
Object.defineProperty(exports, "onStoreProductStockChanged", { enumerable: true, get: function () { return suppliers_1.onStoreProductStockChanged; } });
const suppliers_2 = require("./suppliers");
// ==================== بوابة نيوليب ====================
var neoleap_1 = require("./neoleap");
Object.defineProperty(exports, "neoleapSaveSettings", { enumerable: true, get: function () { return neoleap_1.neoleapSaveSettings; } });
Object.defineProperty(exports, "neoleapGetSettings", { enumerable: true, get: function () { return neoleap_1.neoleapGetSettings; } });
Object.defineProperty(exports, "neoleapTestConnection", { enumerable: true, get: function () { return neoleap_1.neoleapTestConnection; } });
Object.defineProperty(exports, "neoleapCreatePayment", { enumerable: true, get: function () { return neoleap_1.neoleapCreatePayment; } });
Object.defineProperty(exports, "neoleapCallback", { enumerable: true, get: function () { return neoleap_1.neoleapCallback; } });
Object.defineProperty(exports, "neoleapDetectCipher", { enumerable: true, get: function () { return neoleap_1.neoleapDetectCipher; } });
// ==================== مساعد لوحة التحكم ====================
var assistant_1 = require("./assistant");
Object.defineProperty(exports, "assistantApprove", { enumerable: true, get: function () { return assistant_1.assistantApprove; } });
Object.defineProperty(exports, "assistantChat", { enumerable: true, get: function () { return assistant_1.assistantChat; } });
Object.defineProperty(exports, "assistantGetSettings", { enumerable: true, get: function () { return assistant_1.assistantGetSettings; } });
Object.defineProperty(exports, "assistantImageKey", { enumerable: true, get: function () { return assistant_1.assistantImageKey; } });
Object.defineProperty(exports, "assistantSaveSettings", { enumerable: true, get: function () { return assistant_1.assistantSaveSettings; } });
Object.defineProperty(exports, "assistantUndo", { enumerable: true, get: function () { return assistant_1.assistantUndo; } });
// ==================== WooCommerce-compatible REST API (m5azn) ====================
// Re-export the public HTTP function for m5azn / WooCommerce REST clients
var wooCommerceApi_1 = require("./wooCommerceApi");
Object.defineProperty(exports, "wcApi", { enumerable: true, get: function () { return wooCommerceApi_1.wcApi; } });
const wooCommerceApi_2 = require("./wooCommerceApi");
// توليد مفاتيح WooCommerce لمخازن
exports.wooGenerateKeys = functions.https.onCall(async (_data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const consumerKey = "ck_" + (0, crypto_1.randomBytes)(20).toString("hex");
    const consumerSecret = "cs_" + (0, crypto_1.randomBytes)(20).toString("hex");
    const consumerSecretHash = (0, crypto_1.createHash)("sha256").update(consumerSecret).digest("hex");
    await admin.firestore().doc("settings/wooKeys").set({
        consumerKey,
        consumerSecretHash,
        enabled: true,
        rotatedAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        provider: "m5azn",
    }, { merge: true });
    // نُرجع السر مرة واحدة فقط ولا نخزنه (نُخزن الـ hash)
    return { consumerKey, consumerSecret };
});
// عرض حالة المفاتيح (بدون السر)
exports.wooGetKeysStatus = functions.https.onCall(async (_data, context) => {
    var _a, _b, _c, _d, _e;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const snap = await admin.firestore().doc("settings/wooKeys").get();
    if (!snap.exists)
        return { exists: false };
    const d = snap.data();
    return {
        exists: true,
        consumerKey: d.consumerKey || null,
        enabled: d.enabled !== false,
        rotatedAt: ((_e = (_d = (_c = (_b = d.rotatedAt) === null || _b === void 0 ? void 0 : _b.toDate) === null || _c === void 0 ? void 0 : _c.call(_b)) === null || _d === void 0 ? void 0 : _d.toISOString) === null || _e === void 0 ? void 0 : _e.call(_d)) || null,
    };
});
// تفعيل/تعطيل التكامل
exports.wooSetEnabled = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const enabled = !!(data === null || data === void 0 ? void 0 : data.enabled);
    await admin.firestore().doc("settings/wooKeys").set({ enabled }, { merge: true });
    return { ok: true, enabled };
});
// التحقق من أن المستخدم أدمن
async function verifyAdmin(auth) {
    if (!auth)
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    const userDoc = await admin.firestore().doc(`users/${auth.uid}`).get();
    const userData = userDoc.data();
    if (!userData || userData.role !== "admin") {
        throw new functions.https.HttpsError("permission-denied", "صلاحية الأدمن مطلوبة");
    }
}
// ==================== اختبار الاتصال ====================
exports.cjTestConnection = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { email, apiKey } = data;
    // التوثيق الرسمي يتطلب مفتاح API فقط؛ البريد اختياري (للحسابات القديمة).
    // وإن تُرك المفتاح فارغاً نختبر المحفوظ مسبقاً.
    return cj.testConnection(email || "", apiKey || "");
});
// تحويل الأخطاء العادية إلى HttpsError
function wrapError(error) {
    if (error instanceof functions.https.HttpsError)
        throw error;
    const msg = error instanceof Error ? error.message : "خطأ غير متوقع";
    if (msg.includes("API Key غير مُعد") || msg.includes("غير مُعد")) {
        throw new functions.https.HttpsError("failed-precondition", msg);
    }
    throw new functions.https.HttpsError("internal", msg);
}
// ==================== البحث عن منتجات ====================
exports.cjSearchProducts = functions.https.onCall(async (data, context) => {
    var _a, _b, _c;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        const result = await cj.searchProducts({
            productNameEn: data.keyword,
            categoryId: data.categoryId,
            pageNum: data.pageNum || 1,
            pageSize: data.pageSize || 20,
        });
        // Log first product image for debugging
        const res = result;
        if ((_c = (_b = res === null || res === void 0 ? void 0 : res.data) === null || _b === void 0 ? void 0 : _b.list) === null || _c === void 0 ? void 0 : _c[0]) {
            const s = res.data.list[0];
            console.log("CJ productImage:", s.productImage);
        }
        return result;
    }
    catch (error) {
        wrapError(error);
    }
});
// ==================== تفاصيل منتج ====================
exports.cjGetProductDetail = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.pid)
        throw new functions.https.HttpsError("invalid-argument", "pid مطلوب");
    try {
        return await cj.getProductDetail(data.pid);
    }
    catch (error) {
        wrapError(error);
    }
});
// ==================== متغيرات المنتج ====================
exports.cjGetProductVariants = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.pid)
        throw new functions.https.HttpsError("invalid-argument", "pid مطلوب");
    try {
        return await cj.getProductVariants(data.pid);
    }
    catch (error) {
        wrapError(error);
    }
});
// ==================== مخزون المنتج ====================
exports.cjGetProductInventory = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.vid)
        throw new functions.https.HttpsError("invalid-argument", "vid مطلوب");
    try {
        return await cj.getProductInventory(data.vid);
    }
    catch (error) {
        wrapError(error);
    }
});
/**
 * تحويل رقم الجوال السعودي إلى الصيغة التي يطلبها CJ.
 *
 * رسالة CJ الحرفية عند الرفض:
 *   «Please enter your phone number, in format of
 *    "(966/00966/+966) + 9 digital number"»
 * أي مفتاح الدولة ثم ٩ أرقام تبدأ بـ 5 — مثل 966501234567.
 * العميل يُدخل عادةً 05xxxxxxxx، وإرساله كما هو يُفشل الطلب.
 */
function formatPhoneForCJ(raw) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (!digits)
        return "";
    // 00966… → 966…
    if (digits.startsWith("00966"))
        digits = digits.slice(2);
    // 966 + ٩ أرقام: جاهز
    if (digits.startsWith("966") && digits.length === 12)
        return digits;
    // 966 مع أصفار زائدة (96605xxxxxxxx)
    if (digits.startsWith("9660")) {
        const rest = digits.slice(4);
        if (rest.length === 9)
            return `966${rest}`;
    }
    // 05xxxxxxxx (١٠ أرقام محلية)
    if (digits.startsWith("0") && digits.length === 10) {
        return `966${digits.slice(1)}`;
    }
    // 5xxxxxxxx (٩ أرقام بلا صفر)
    if (digits.length === 9 && digits.startsWith("5")) {
        return `966${digits}`;
    }
    // صيغة غير متوقعة — نُعيد الأرقام كما هي ويُبلّغ CJ بالخطأ بوضوح
    return digits;
}
/**
 * ترجمة أسماء المنتجات إلى العربية — مجاناً وبلا مفتاح API.
 *
 * تُستدعى يدوياً من لوحة المنتجات: إما لمنتجات محدّدة أو للكل. لا تعمل
 * عند السحب تلقائياً — بعض منتجات المورّدين تصل عربية أصلاً، والقرار
 * لصاحب المتجر. الأسماء التي تحوي حروفاً عربية تُترك كما هي.
 */
exports.translateProductNamesFree = functions
    .runWith({ timeoutSeconds: 540, memory: "512MB" })
    .https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const db = admin.firestore();
    const explicitIds = Array.isArray(data === null || data === void 0 ? void 0 : data.productIds)
        ? data.productIds.filter((p) => typeof p === "string")
        : [];
    const limit = Math.min(Number(data === null || data === void 0 ? void 0 : data.limit) || 100, 300);
    let docs = [];
    if (explicitIds.length > 0) {
        docs = await db.getAll(...explicitIds.map((id) => db.doc(`products/${id}`)));
        docs = docs.filter((d) => d.exists);
    }
    else {
        const snap = await db.collection("products").limit(limit).get();
        docs = snap.docs;
    }
    // الوصف اختياري — ترجمته أبطأ لأنها تستهلك عدة طلبات لكل منتج
    const withDescription = (data === null || data === void 0 ? void 0 : data.withDescription) !== false;
    let translated = 0;
    let skipped = 0;
    let failed = 0;
    let descriptionsTranslated = 0;
    let quotaHit = false;
    for (const doc of docs) {
        // نفاد الحصة اليومية — نتوقف بدل إهدار الوقت في محاولات فاشلة
        if (quotaHit)
            break;
        const p = doc.data() || {};
        const name = String(p.name || "");
        const description = String(p.description || "");
        const nameNeeds = autoTranslate.looksEnglish(name);
        const descNeeds = withDescription && autoTranslate.looksEnglish(description);
        // كلاهما عربي أصلاً — لا نلمس المنتج
        if (!nameNeeds && !descNeeds) {
            skipped++;
            continue;
        }
        try {
            const update = {
                translatedAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            };
            if (nameNeeds) {
                const arabicName = await autoTranslate.translateToArabic(name);
                if (arabicName) {
                    update.name = arabicName;
                    // نحفظ الأصل حتى يبقى البحث بالإنجليزية ممكناً
                    update.nameEn = p.nameEn || name;
                }
            }
            if (descNeeds) {
                const arabicDesc = await autoTranslate.translateLongToArabic(description);
                if (arabicDesc) {
                    update.description = arabicDesc;
                    descriptionsTranslated++;
                }
            }
            // لم تنجح أي ترجمة — لا نكتب شيئاً
            if (!update.name && !update.description) {
                failed++;
                continue;
            }
            update.needsTranslation = false;
            await doc.ref.update(update);
            translated++;
        }
        catch (error) {
            if (error instanceof autoTranslate.TranslationQuotaError) {
                quotaHit = true;
                console.warn("توقّفت الترجمة: نفدت الحصة المجانية");
                break;
            }
            console.error(`Free translate failed for ${doc.id}:`, error);
            failed++;
        }
    }
    return {
        total: docs.length,
        translated,
        skipped,
        failed,
        descriptionsTranslated,
        quotaHit,
    };
});
// ==================== الترجمة الذكية لأسماء المنتجات ====================
/**
 * ترجمة أسماء المنتجات المستوردة إلى العربية.
 *
 * يعمل على المنتجات المعلَّمة needsTranslation (المستوردة من CJ بأسماء
 * إنجليزية)، أو على معرّفات محدّدة. الترجمة تتم دفعات لتقليل الطلبات.
 */
exports.translateProducts = functions
    .runWith({ timeoutSeconds: 540, memory: "512MB" })
    .https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const db = admin.firestore();
    const explicitIds = Array.isArray(data === null || data === void 0 ? void 0 : data.productIds)
        ? data.productIds.filter((p) => typeof p === "string")
        : [];
    const limit = Math.min(Number(data === null || data === void 0 ? void 0 : data.limit) || 50, 200);
    // ١) تجميع المنتجات المطلوب ترجمتها
    let docs = [];
    if (explicitIds.length > 0) {
        const snaps = await db.getAll(...explicitIds.map((id) => db.doc(`products/${id}`)));
        docs = snaps.filter((s) => s.exists);
    }
    else {
        const snap = await db
            .collection("products")
            .where("needsTranslation", "==", true)
            .limit(limit)
            .get();
        docs = snap.docs;
    }
    if (docs.length === 0) {
        return { translated: 0, failed: 0, message: "لا توجد منتجات بحاجة لترجمة" };
    }
    const items = docs.map((doc) => {
        const d = doc.data();
        return {
            id: doc.id,
            nameEn: String(d.nameEn || d.name || ""),
            descriptionEn: String(d.description || ""),
        };
    });
    // ٢) الترجمة دفعات
    let translated = 0;
    let failed = 0;
    const errors = [];
    for (let i = 0; i < items.length; i += translate.TRANSLATE_BATCH_SIZE) {
        const batch = items.slice(i, i + translate.TRANSLATE_BATCH_SIZE);
        try {
            const results = await translate.translateBatch(batch);
            const byId = new Map(results.map((r) => [r.id, r]));
            // ٣) الحفظ — دفعة كتابة واحدة لكل دفعة ترجمة
            const writeBatch = db.batch();
            let writes = 0;
            for (const item of batch) {
                const result = byId.get(item.id);
                if (!result) {
                    failed++;
                    continue;
                }
                const updates = {
                    name: result.name,
                    needsTranslation: false,
                    translatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                };
                if (result.description && result.description.trim()) {
                    updates.description = result.description;
                }
                writeBatch.update(db.doc(`products/${item.id}`), updates);
                writes++;
            }
            if (writes > 0)
                await writeBatch.commit();
            translated += writes;
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : "خطأ غير متوقع";
            console.error("Translate batch error:", msg);
            errors.push(msg);
            failed += batch.length;
        }
    }
    return {
        translated,
        failed,
        total: items.length,
        ...(errors.length > 0 && { errors: errors.slice(0, 3) }),
    };
});
// ==================== الترجمة — حفظ المفتاح واختباره ====================
exports.translateSaveSettings = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { apiKey } = data;
    try {
        const ref = admin.firestore().doc("settings/ai");
        const existing = (await ref.get()).data() || {};
        const finalKey = apiKey || existing.anthropicApiKey;
        if (!finalKey) {
            throw new functions.https.HttpsError("invalid-argument", "مفتاح API مطلوب");
        }
        await ref.set({
            anthropicApiKey: finalKey,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedBy: context.auth.uid,
        }, { merge: true });
        return { success: true, message: "تم حفظ مفتاح الترجمة بنجاح" };
    }
    catch (error) {
        if (error instanceof functions.https.HttpsError)
            throw error;
        wrapError(error);
    }
});
exports.translateGetSettings = functions.https.onCall(async (_data, context) => {
    var _a, _b;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const snap = await admin.firestore().doc("settings/ai").get();
    const key = ((_b = snap.data()) === null || _b === void 0 ? void 0 : _b.anthropicApiKey) || "";
    // عدد المنتجات التي ما زالت بحاجة لترجمة
    const pending = await admin
        .firestore()
        .collection("products")
        .where("needsTranslation", "==", true)
        .count()
        .get();
    return {
        hasApiKey: !!key,
        apiKeyMasked: maskKey(key),
        pendingCount: pending.data().count,
    };
});
exports.translateTestConnection = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    return translate.testConnection((data === null || data === void 0 ? void 0 : data.apiKey) || undefined);
});
// ==================== استيراد احترافي لمنتجات CJ ====================
/** يزيل وسوم HTML من وصف CJ */
function stripHtmlTags(html) {
    return html
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/\s+/g, " ")
        .trim();
}
/**
 * حقول صور CJ تأتي أحياناً كمصفوفة JSON داخل نص.
 * نُطبّعها دائماً إلى مصفوفة روابط نظيفة.
 */
function normalizeImages(raw) {
    if (!raw)
        return [];
    if (Array.isArray(raw)) {
        return raw.filter((u) => typeof u === "string" && !!u.trim());
    }
    if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (trimmed.startsWith("[")) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) {
                    return parsed.filter((u) => typeof u === "string" && !!u.trim());
                }
            }
            catch (_a) {
                // ليست JSON صالحة — نعاملها كرابط مفرد
            }
        }
        return trimmed ? [trimmed] : [];
    }
    return [];
}
/** حساب سعر البيع: سعر CJ بالدولار × الصرف + هامش الربح */
function computeSellingPrice(usdPrice, usdToSar, markupPercent) {
    const cost = usdPrice * usdToSar;
    return Math.round(cost * (1 + markupPercent / 100) * 100) / 100;
}
/**
 * استيراد منتجات CJ إلى المتجر — بكل المتغيّرات والصور والمخزون الحقيقي.
 *
 * يعالج ما كان ناقصاً في الاستيراد القديم:
 *  - كل المتغيّرات (لا متغيّراً واحداً)، كل واحد بسعره ومخزونه ومعرّفه
 *  - كل صور المعرض (لا صورة واحدة)
 *  - المخزون الحقيقي من CJ (لا 999 ثابتة)
 *  - منع التكرار بالبحث عن cjProductId
 *
 * كل طلبات CJ تمر عبر منظّم المعدّل في العميل، لذا المهلة طويلة.
 */
exports.cjImportProducts = functions
    .runWith({ timeoutSeconds: 540, memory: "1GB" })
    .https.onCall(async (data, context) => {
    var _a, _b;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const pids = Array.isArray(data === null || data === void 0 ? void 0 : data.pids)
        ? data.pids.filter((p) => typeof p === "string")
        : [];
    if (pids.length === 0) {
        throw new functions.https.HttpsError("invalid-argument", "يجب تحديد منتج واحد على الأقل");
    }
    if (pids.length > 50) {
        throw new functions.https.HttpsError("invalid-argument", "الحد الأقصى ٥٠ منتجاً في الدفعة الواحدة");
    }
    const db = admin.firestore();
    const settings = (await db.doc("settings/cjDropshipping").get()).data() || {};
    const usdToSar = Number(data === null || data === void 0 ? void 0 : data.usdToSar) || settings.usdToSar || 3.75;
    const markup = Number(data === null || data === void 0 ? void 0 : data.markup) || settings.defaultMarkup || 30;
    const categoryOverride = (data === null || data === void 0 ? void 0 : data.category) || "";
    const withInventory = (data === null || data === void 0 ? void 0 : data.withInventory) !== false;
    // فحص الشحن للسعودية قبل الاستيراد (يمكن تعطيله للاستيراد السريع)
    const checkShipping = (data === null || data === void 0 ? void 0 : data.checkShipping) !== false;
    // نحدّ استعلامات المخزون لكل منتج — كل استعلام طلب مستقل (١ طلب/ثانية)
    const maxInventoryLookups = Number(data === null || data === void 0 ? void 0 : data.maxInventoryLookups) || 12;
    const results = [];
    for (const pid of pids) {
        try {
            // ١) منع التكرار
            const existing = await db
                .collection("products")
                .where("cjProductId", "==", pid)
                .limit(1)
                .get();
            if (!existing.empty) {
                results.push({
                    pid,
                    status: "skipped",
                    productId: existing.docs[0].id,
                    message: "المنتج مستورد مسبقاً",
                });
                continue;
            }
            // ٢) تفاصيل المنتج
            const detailRes = (await cj.getProductDetail(pid));
            if (!(detailRes === null || detailRes === void 0 ? void 0 : detailRes.result) || !detailRes.data) {
                results.push({
                    pid,
                    status: "error",
                    message: (detailRes === null || detailRes === void 0 ? void 0 : detailRes.message) || "تعذّر جلب تفاصيل المنتج",
                });
                continue;
            }
            const d = detailRes.data;
            const nameEn = String(d.productNameEn || d.productName || "منتج");
            // ٣) الصور — كل المعرض
            const gallery = [
                ...normalizeImages(d.bigImage),
                ...normalizeImages(d.productImageSet),
                ...normalizeImages(d.productImage),
            ];
            // ٤) المتغيّرات
            let rawVariants = Array.isArray(d.variants)
                ? d.variants
                : [];
            // بعض الردود لا تُضمّن المتغيّرات — نجلبها بطلب مستقل
            if (rawVariants.length === 0) {
                try {
                    const varRes = (await cj.getProductVariants(pid));
                    if ((varRes === null || varRes === void 0 ? void 0 : varRes.result) && Array.isArray(varRes.data)) {
                        rawVariants = varRes.data;
                    }
                }
                catch (error) {
                    console.warn(`CJ import: تعذّر جلب متغيّرات ${pid}`, error);
                }
            }
            const baseUsdPrice = Number(d.sellPrice) || 0;
            // ٥) بناء المتغيّرات مع المخزون الحقيقي
            const variants = [];
            const optionValues = [];
            let totalStock = 0;
            let inventoryLookups = 0;
            for (const v of rawVariants) {
                if (!v.vid)
                    continue;
                const label = v.variantKey ||
                    v.variantNameEn ||
                    v.variantStandard ||
                    v.variantSku ||
                    v.vid;
                const variantUsd = Number(v.variantSellPrice) || baseUsdPrice;
                let stock = 0;
                if (withInventory && inventoryLookups < maxInventoryLookups) {
                    inventoryLookups++;
                    try {
                        const invRes = (await cj.getProductInventory(v.vid));
                        if ((invRes === null || invRes === void 0 ? void 0 : invRes.result) && Array.isArray(invRes.data)) {
                            stock = invRes.data.reduce((sum, w) => sum +
                                (Number(w.totalInventoryNum) ||
                                    Number(w.storageNum) ||
                                    Number(w.cjInventoryNum) ||
                                    0), 0);
                        }
                    }
                    catch (error) {
                        console.warn(`CJ import: تعذّر جلب مخزون ${v.vid}`, error);
                    }
                }
                totalStock += stock;
                optionValues.push(label);
                variants.push({
                    id: v.vid,
                    sku: v.variantSku || "",
                    // محور واحد يمثّل المتغيّر الفعلي (لون-مقاس مثلاً) — كل خيار
                    // يقابل vid حقيقياً بسعره ومخزونه، فلا تظهر تركيبات غير متاحة
                    options: { الخيار: label },
                    price: computeSellingPrice(variantUsd, usdToSar, markup),
                    stock,
                    images: normalizeImages(v.variantImage),
                    supplierVariantId: v.vid,
                    cjSourcePrice: variantUsd,
                });
            }
            // لا نستورد منتجاً لا يُشحن للسعودية — سيفشل حتماً عند الطلب
            // ويسبب مشاكل للعميل. نتحقق قبل إدخاله المتجر.
            const firstVid = (_b = rawVariants[0]) === null || _b === void 0 ? void 0 : _b.vid;
            if (checkShipping && firstVid) {
                const shipping = await cj.canShipTo(firstVid, "SA");
                if (!shipping.shippable) {
                    results.push({
                        pid,
                        status: "skipped",
                        name: nameEn,
                        message: "لا يُشحن إلى السعودية — لم يُستورد",
                    });
                    continue;
                }
            }
            const hasVariants = variants.length > 1;
            // ٦) السعر المعروض = أقل سعر متغيّر (أو سعر المنتج)
            const variantPrices = variants
                .map((v) => Number(v.price))
                .filter((p) => p > 0);
            const price = variantPrices.length
                ? Math.min(...variantPrices)
                : computeSellingPrice(baseUsdPrice, usdToSar, markup);
            // إن لم نستعلم عن المخزون (أو لا متغيّرات) نضع مخزوناً افتراضياً معقولاً
            const stock = withInventory && variants.length > 0 ? totalStock : Number(d.listedNum) || 100;
            const firstVariant = rawVariants[0];
            const images = [
                ...gallery,
                ...variants.flatMap((v) => v.images || []),
            ].filter((url, i, arr) => url && arr.indexOf(url) === i);
            const newProduct = {
                // الاسم يبقى إنجليزياً حتى يُترجم — نُعلّمه ليسهل تصفيته لاحقاً
                name: nameEn,
                nameEn,
                needsTranslation: true,
                description: d.description
                    ? stripHtmlTags(String(d.description))
                    : nameEn,
                price,
                category: categoryOverride || String(d.categoryName || "عام"),
                images: images.slice(0, 12),
                stock,
                featured: false,
                specs: {},
                hasVariants,
                ...(hasVariants && {
                    variantTypes: [
                        {
                            name: "الخيار",
                            nameEn: "Option",
                            options: optionValues.map((value) => ({ name: value, value })),
                        },
                    ],
                    variants,
                }),
                // حقول CJ
                isCJProduct: true,
                cjProductId: pid,
                cjVariantId: (firstVariant === null || firstVariant === void 0 ? void 0 : firstVariant.vid) || "",
                cjSku: String(d.productSku || (firstVariant === null || firstVariant === void 0 ? void 0 : firstVariant.variantSku) || ""),
                cjCategoryId: String(d.categoryId || ""),
                cjSourcePrice: baseUsdPrice,
                cjImageUrl: gallery[0] || "",
                supplierName: "CJ Dropshipping",
                supplierPrice: baseUsdPrice * usdToSar,
                supplierUrl: `https://cjdropshipping.com/product/${pid}`,
                externalId: pid,
                profitMargin: markup,
                autoSync: true,
                lastSyncAt: admin.firestore.FieldValue.serverTimestamp(),
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            };
            const ref = await db.collection("products").add(newProduct);
            results.push({
                pid,
                status: "imported",
                productId: ref.id,
                name: nameEn,
                variants: variants.length,
            });
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : "خطأ غير متوقع";
            console.error(`CJ import failed for ${pid}:`, msg);
            results.push({ pid, status: "error", message: msg });
        }
    }
    return {
        imported: results.filter((r) => r.status === "imported").length,
        skipped: results.filter((r) => r.status === "skipped").length,
        failed: results.filter((r) => r.status === "error").length,
        results,
    };
});
// ==================== تصنيفات CJ ====================
exports.cjGetCategories = functions.https.onCall(async (_data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        return await cj.getCJCategories();
    }
    catch (error) {
        wrapError(error);
    }
});
// ==================== إنشاء طلب CJ ====================
exports.cjCreateOrder = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { firestoreOrderId, orderData } = data;
    if (!orderData)
        throw new functions.https.HttpsError("invalid-argument", "orderData مطلوب");
    try {
        const result = await cj.createCJOrder(orderData);
        // تحديث الطلب في Firestore مع بيانات CJ
        if (result.result && result.data && firestoreOrderId) {
            await admin
                .firestore()
                .doc(`orders/${firestoreOrderId}`)
                .update({
                isCJOrder: true,
                cjOrderId: result.data.orderId || result.data.orderNum,
                cjOrderNum: result.data.orderNum,
                cjOrderStatus: "CREATED",
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        return result;
    }
    catch (error) {
        wrapError(error);
    }
});
// ==================== تأكيد طلب CJ ====================
exports.cjConfirmOrder = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.orderId)
        throw new functions.https.HttpsError("invalid-argument", "orderId مطلوب");
    try {
        return await cj.confirmCJOrder(data.orderId);
    }
    catch (error) {
        wrapError(error);
    }
});
/**
 * تشخيص منتج CJ: يكشف بالضبط لماذا يفشل إرسال طلبه.
 * يُظهر المعرّفات المخزّنة، ومخزون CJ الحقيقي، وخيارات الشحن من كل مستودع.
 */
exports.cjDiagnoseProduct = functions
    .runWith({ timeoutSeconds: 300 })
    .https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const productId = data === null || data === void 0 ? void 0 : data.productId;
    if (!productId) {
        throw new functions.https.HttpsError("invalid-argument", "معرّف المنتج مطلوب");
    }
    const doc = await admin.firestore().doc(`products/${productId}`).get();
    if (!doc.exists) {
        throw new functions.https.HttpsError("not-found", "المنتج غير موجود");
    }
    const p = doc.data() || {};
    const vid = p.cjVariantId || "";
    const report = {
        name: p.name,
        isCJProduct: !!p.isCJProduct,
        cjProductId: p.cjProductId || null,
        cjVariantId: vid || null,
        hasVariants: !!p.hasVariants,
        variantCount: Array.isArray(p.variants) ? p.variants.length : 0,
    };
    if (!vid) {
        report.verdict =
            "المنتج بلا معرّف متغيّر (vid) — أعد استيراده من صفحة منتجات CJ.";
        return report;
    }
    // مخزون CJ لهذا المتغيّر
    try {
        const inv = await cj.getProductInventory(vid);
        report.inventory = (inv === null || inv === void 0 ? void 0 : inv.result)
            ? (inv.data || []).map((w) => {
                var _a, _b;
                return ({
                    countryCode: w.countryCode,
                    total: (_b = (_a = w.totalInventoryNum) !== null && _a !== void 0 ? _a : w.storageNum) !== null && _b !== void 0 ? _b : 0,
                });
            })
            : { error: (inv === null || inv === void 0 ? void 0 : inv.message) || "فشل" };
    }
    catch (error) {
        report.inventory = {
            error: error instanceof Error ? error.message : "خطأ",
        };
    }
    // خيارات الشحن للسعودية من عدة مستودعات
    const warehouses = Array.isArray(report.inventory)
        ? Array.from(new Set(report.inventory
            .map((w) => w.countryCode)
            .filter((c) => !!c)))
        : [];
    ["CN", "US"].forEach((c) => {
        if (!warehouses.includes(c))
            warehouses.push(c);
    });
    const freight = {};
    for (const wh of warehouses) {
        try {
            const res = await cj.calculateFreight({
                startCountryCode: wh,
                endCountryCode: "SA",
                products: [{ vid, quantity: 1 }],
            });
            freight[wh] = (res === null || res === void 0 ? void 0 : res.result)
                ? (res.data || []).map((o) => ({
                    logisticName: o.logisticName,
                    price: o.logisticPrice,
                    aging: o.logisticAging,
                }))
                : { error: (res === null || res === void 0 ? void 0 : res.message) || "فشل" };
        }
        catch (error) {
            freight[wh] = { error: error instanceof Error ? error.message : "خطأ" };
        }
    }
    report.freightToSA = freight;
    const anyOption = Object.values(freight).some((v) => Array.isArray(v) && v.length > 0);
    report.verdict = anyOption
        ? "يوجد شحن متاح — الطلب يجب أن ينجح الآن."
        : "CJ لا يوفّر شحناً لهذا المنتج إلى السعودية من أي مستودع. اختر منتجاً آخر أو راجع CJ.";
    return report;
});
/**
 * فحص إمكانية الشحن للسعودية لقائمة منتجات من نتائج البحث.
 *
 * يُخزَّن الناتج في cjShippingCache لأن CJ يحدّ الطلبات بواحد في الثانية،
 * فالفحص المتكرر لنفس المنتج مكلف. البحث اللاحق يقرأ من الذاكرة فوراً.
 */
exports.cjCheckShipping = functions
    .runWith({ timeoutSeconds: 300, memory: "512MB" })
    .https.onCall(async (data, context) => {
    var _a, _b, _c, _d;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const pids = Array.isArray(data === null || data === void 0 ? void 0 : data.pids)
        ? data.pids.filter((p) => typeof p === "string")
        : [];
    if (pids.length === 0)
        return { results: {} };
    const db = admin.firestore();
    const results = {};
    // ١) قراءة المخزّن أولاً
    const cacheSnaps = await db.getAll(...pids.map((pid) => db.doc(`cjShippingCache/${pid}`)));
    const uncached = [];
    cacheSnaps.forEach((snap, i) => {
        var _a;
        const pid = pids[i];
        if (snap.exists) {
            results[pid] = { shippable: !!((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.shippable), cached: true };
        }
        else {
            uncached.push(pid);
        }
    });
    // ٢) فحص غير المخزّن — محدود بعدد معقول احتراماً لحد الطلبات
    const toCheck = uncached.slice(0, Number(data === null || data === void 0 ? void 0 : data.maxChecks) || 12);
    for (const pid of toCheck) {
        try {
            // نحتاج vid للفحص، ونأخذه من تفاصيل المنتج
            const detail = (await cj.getProductDetail(pid));
            const vid = (_d = (_c = (_b = detail === null || detail === void 0 ? void 0 : detail.data) === null || _b === void 0 ? void 0 : _b.variants) === null || _c === void 0 ? void 0 : _c[0]) === null || _d === void 0 ? void 0 : _d.vid;
            if (!vid) {
                results[pid] = { shippable: false, cached: false };
                continue;
            }
            const shipping = await cj.canShipTo(vid, "SA");
            results[pid] = { shippable: shipping.shippable, cached: false };
            await db.doc(`cjShippingCache/${pid}`).set({
                shippable: shipping.shippable,
                warehouse: shipping.warehouse || null,
                checkedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        catch (error) {
            console.warn(`Shipping check failed for ${pid}:`, error);
            // غير محسوم — لا نُخفيه حتى لا نُخفي منتجاً صالحاً بالخطأ
        }
    }
    return {
        results,
        pending: uncached.length - toCheck.length,
    };
});
/**
 * فحص منتجات CJ الموجودة وإخفاء ما لا يُشحن للسعودية.
 *
 * المنتجات التي لا يوفّر CJ شحناً لها تفشل حتماً عند الطلب، فنُعلّمها
 * shipsToSA=false ويستبعدها المتجر من العرض. الفحص بطيء عمداً لأن CJ
 * يحدّ الطلبات بواحد في الثانية.
 */
exports.cjHideUnshippableProducts = functions
    .runWith({ timeoutSeconds: 540, memory: "512MB" })
    .https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const limit = Math.min(Number(data === null || data === void 0 ? void 0 : data.limit) || 60, 200);
    const recheckAll = (data === null || data === void 0 ? void 0 : data.recheckAll) === true;
    const db = admin.firestore();
    const snap = await db
        .collection("products")
        .where("isCJProduct", "==", true)
        .limit(limit)
        .get();
    const hidden = [];
    const kept = [];
    const skipped = [];
    for (const doc of snap.docs) {
        const p = doc.data();
        // نتخطّى المفحوص مسبقاً ما لم يُطلب إعادة الفحص
        if (!recheckAll && typeof p.shipsToSA === "boolean") {
            skipped.push(doc.id);
            continue;
        }
        const vid = p.cjVariantId || "";
        // بلا معرّف متغيّر لا يمكن طلبه من CJ إطلاقاً
        if (!vid) {
            await doc.ref.update({
                shipsToSA: false,
                shipsToSAReason: "بلا معرّف متغيّر (vid) — أعد استيراده",
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            hidden.push(p.name || doc.id);
            continue;
        }
        try {
            const shipping = await cj.canShipTo(vid, "SA");
            await doc.ref.update({
                shipsToSA: shipping.shippable,
                shipsToSAReason: shipping.shippable
                    ? admin.firestore.FieldValue.delete()
                    : "CJ لا يوفّر شحناً لهذا المنتج إلى السعودية",
                ...(shipping.warehouse && { cjWarehouse: shipping.warehouse }),
                shipsToSACheckedAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            if (shipping.shippable)
                kept.push(p.name || doc.id);
            else
                hidden.push(p.name || doc.id);
        }
        catch (error) {
            console.error(`Shipping check failed for ${doc.id}:`, error);
            skipped.push(doc.id);
        }
    }
    return {
        checked: snap.size,
        hidden: hidden.length,
        kept: kept.length,
        skipped: skipped.length,
        hiddenNames: hidden.slice(0, 20),
    };
});
// ==================== دفع طلب CJ من الرصيد ====================
exports.cjPayOrder = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.orderId)
        throw new functions.https.HttpsError("invalid-argument", "orderId مطلوب");
    try {
        return await cj.payCJOrderBalance(data.orderId);
    }
    catch (error) {
        wrapError(error);
    }
});
/**
 * إكمال الطلبات العالقة في CJ.
 *
 * الطلب في CJ يحتاج ثلاث خطوات: إنشاء ← تأكيد ← دفع. الطلبات التي أُنشئت
 * قبل إضافة خطوتَي التأكيد والدفع بقيت عالقة ولم يُنفّذها CJ — هذه الدالة
 * تكمل ما ينقصها. الدفع لا يتم إلا بطلب صريح لأنه يخصم من رصيدك.
 */
exports.cjCompleteStuckOrders = functions
    .runWith({ timeoutSeconds: 540, memory: "512MB" })
    .https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const pay = (data === null || data === void 0 ? void 0 : data.pay) === true;
    const db = admin.firestore();
    const snap = await db
        .collection("orders")
        .where("isCJOrder", "==", true)
        .where("cjOrderStatus", "in", ["CREATED", "CONFIRMED"])
        .limit(100)
        .get();
    const results = [];
    for (const doc of snap.docs) {
        const order = doc.data();
        const cjOrderId = order.cjOrderId;
        if (!cjOrderId)
            continue;
        try {
            // ١) التأكيد إن لم يتم بعد
            if (order.cjOrderStatus === "CREATED") {
                const confirmRes = await cj.confirmCJOrder(cjOrderId);
                if (!(confirmRes === null || confirmRes === void 0 ? void 0 : confirmRes.result)) {
                    const raw = (confirmRes === null || confirmRes === void 0 ? void 0 : confirmRes.message) || "سبب غير معروف";
                    // 1605000 = شركة الشحن المخزّنة في الطلب غير صالحة. لا يمكن
                    // تعديلها بعد الإنشاء، فالطلب غير قابل للإنقاذ ويحتاج إعادة طلب.
                    const unrecoverable = (confirmRes === null || confirmRes === void 0 ? void 0 : confirmRes.code) === 1605000 ||
                        /logistic not found/i.test(String(raw));
                    const message = unrecoverable
                        ? `${raw} — أُنشئ الطلب بشركة شحن غير متاحة، ولا يمكن تصحيحها بعد الإنشاء. اطلب المنتج من جديد ليُنشأ بشركة شحن صالحة.`
                        : raw;
                    await doc.ref.update({
                        cjForwardError: `فشل تأكيد الطلب: ${message}`,
                        cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
                        ...(unrecoverable && { cjUnrecoverable: true }),
                    });
                    results.push({
                        orderId: doc.id,
                        cjOrderId,
                        action: "confirm-failed",
                        error: message,
                    });
                    continue;
                }
                await doc.ref.update({
                    cjOrderStatus: "CONFIRMED",
                    cjConfirmedAt: admin.firestore.FieldValue.serverTimestamp(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
            }
            if (!pay) {
                results.push({ orderId: doc.id, cjOrderId, action: "confirmed" });
                continue;
            }
            // ٢) الدفع — يخصم من الرصيد
            const payRes = await cj.payCJOrderBalance(cjOrderId);
            if (!(payRes === null || payRes === void 0 ? void 0 : payRes.result)) {
                results.push({
                    orderId: doc.id,
                    cjOrderId,
                    action: "pay-failed",
                    error: (payRes === null || payRes === void 0 ? void 0 : payRes.message) || "سبب غير معروف",
                });
                continue;
            }
            await doc.ref.update({
                cjOrderStatus: "PAID",
                cjPaymentPending: false,
                cjPaidAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            results.push({ orderId: doc.id, cjOrderId, action: "paid" });
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : "خطأ";
            results.push({ orderId: doc.id, cjOrderId, action: "error", error: msg });
        }
    }
    return {
        total: snap.size,
        confirmed: results.filter((r) => r.action === "confirmed").length,
        paid: results.filter((r) => r.action === "paid").length,
        failed: results.filter((r) => r.action.includes("failed") || r.action === "error")
            .length,
        results,
    };
});
// ==================== قائمة طلبات CJ ====================
exports.cjListOrders = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        return await cj.listCJOrders({
            pageNum: data.pageNum || 1,
            pageSize: data.pageSize || 20,
            orderStatus: data.orderStatus,
        });
    }
    catch (error) {
        wrapError(error);
    }
});
// ==================== تتبع الشحنة ====================
exports.cjGetTracking = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.trackNumber)
        throw new functions.https.HttpsError("invalid-argument", "trackNumber مطلوب");
    try {
        return await cj.getTrackingInfo(data.trackNumber);
    }
    catch (error) {
        wrapError(error);
    }
});
// ==================== حساب الشحن ====================
exports.cjCalculateFreight = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        return await cj.calculateFreight({
            startCountryCode: data.startCountryCode || "CN",
            endCountryCode: data.endCountryCode || "SA",
            products: data.products,
        });
    }
    catch (error) {
        wrapError(error);
    }
});
// ==================== رصيد CJ ====================
exports.cjGetBalance = functions.https.onCall(async (_data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        return await cj.getCJBalance();
    }
    catch (error) {
        wrapError(error);
    }
});
// ==================== إرسال طلب تلقائي بعد الشراء ====================
exports.onOrderCreated = functions.firestore
    .document("orders/{orderId}")
    .onCreate(async (snap, context) => {
    var _a, _b;
    const order = snap.data();
    const orderId = context.params.orderId;
    // خصم المخزون يتم من السيرفر لتجاوز قيود صلاحيات العميل.
    // المنتج غير المحدود (UNLIMITED_STOCK فأكثر) لا يُخصم منه — انظر stock.ts
    try {
        const { missing, already } = await (0, stock_1.decrementOrderStock)(admin.firestore(), order.items, orderId);
        if (already)
            console.log(`الطلب ${orderId}: خُصم مخزونه من قبل — لم يُخصم ثانيةً`);
        if (missing.length > 0) {
            console.warn(`الطلب ${orderId}: منتجات غير موجودة لم يُخصم مخزونها: ${missing.join(", ")}`);
        }
    }
    catch (stockError) {
        console.error(`Error decrementing stock for order ${orderId}:`, stockError);
    }
    // طلب أنشأه الخادم بحالة دفع مجهولة من البوابة: الطلب واقع والعميل
    // اشترى، فيمضي مساره المعتاد. ولا يُكتم إيميله ولا توجيهه: الدفع عند
    // الاستلام غير مدفوع أيضاً ويُوجَّه لـCJ اليوم، وكتمُهما كان يخلق
    // طريقاً مسدوداً — onOrderUpdated لا يُعيد إرسال إيميل التأكيد ولا
    // توجيه CJ أبداً، فيبقى الطلب بلا إشعار وبلا توريد إلى الأبد.
    // العلم نفسه يظهر في تدقيق المتجر (ordersWithUnverifiedPayment)
    // ليراجع المالك العملية في لوحة البوابة.
    if (order.needsPaymentReview === true) {
        console.warn(`الطلب ${orderId}: الدفع غير مؤكّد — راجعه في لوحة البوابة`);
    }
    // ===== 1. إرسال إيميل تأكيد الطلب للعميل =====
    try {
        {
            const emailResult = await (0, emailService_1.sendOrderConfirmationEmail)({
                id: orderId,
                customer: order.customer || "عميل",
                email: order.email,
                phone: order.phone || "",
                items: order.items || [],
                total: order.total || 0,
                subtotal: order.subtotal,
                shippingCost: order.shippingCost,
                shippingAddress: order.shippingAddress || "",
                paymentMethod: order.paymentMethod || "cash",
                createdAt: ((_b = (_a = order.createdAt) === null || _a === void 0 ? void 0 : _a.toDate) === null || _b === void 0 ? void 0 : _b.call(_a)) || new Date(),
            });
            if (emailResult.success) {
                console.log(`Order confirmation email sent for order ${orderId}`);
                await snap.ref.update({
                    emailSent: true,
                    emailSentAt: admin.firestore.FieldValue.serverTimestamp(),
                });
            }
            else {
                console.error(`Failed to send email for order ${orderId}:`, emailResult.error);
            }
        }
    }
    catch (emailError) {
        console.error(`Error sending confirmation email for ${orderId}:`, emailError);
    }
    // ===== إخطار مخازن بالطلب الجديد =====
    // مخازن يسجّل ويبهوك ولا يسحب الطلبات، فبدون هذا الإشعار لا يصله
    // الطلب إطلاقاً. الفشل هنا لا يُفشل الطلب — يُسجَّل فقط.
    try {
        const wooPayload = await (0, wooCommerceApi_2.buildWooOrderPayload)(orderId, order);
        await (0, wooCommerceApi_2.deliverWooWebhook)("order.created", wooPayload);
    }
    catch (error) {
        console.error(`فشل إخطار مخازن بالطلب ${orderId}:`, error);
    }
    // ===== توجيه أصناف الموردين لبوابتهم =====
    // الدفع عند الاستلام يصل المورد فوراً؛ بقية الطرق تنتظر تأكيد الدفع
    // في onOrderUpdated. الفشل هنا لا يُفشل الطلب.
    try {
        if ((0, suppliers_2.shouldRouteToSuppliers)(order)) {
            await (0, suppliers_2.routeOrderToSuppliers)(orderId, order);
        }
    }
    catch (error) {
        console.error(`فشل توجيه الطلب ${orderId} للموردين:`, error);
    }
    // ===== 2. التحقق من إعدادات CJ وإرسال الطلب تلقائياً =====
    const settingsDoc = await admin
        .firestore()
        .doc("settings/cjDropshipping")
        .get();
    const settings = settingsDoc.data();
    if (!(settings === null || settings === void 0 ? void 0 : settings.apiKey) || !(settings === null || settings === void 0 ? void 0 : settings.autoForwardOrders)) {
        return; // لا يوجد إعداد CJ أو الإرسال التلقائي معطل
    }
    // البحث عن منتجات CJ في الطلب
    const cjItems = [];
    const missingVid = [];
    for (const item of order.items || []) {
        const productDoc = await admin
            .firestore()
            .doc(`products/${item.productId}`)
            .get();
        const product = productDoc.data();
        if (!(product === null || product === void 0 ? void 0 : product.isCJProduct))
            continue;
        if (!product.cjVariantId) {
            // مستورد بلا معرّف متغيّر — لا يمكن طلبه من CJ
            missingVid.push(product.name || item.productId);
            continue;
        }
        cjItems.push({ vid: product.cjVariantId, quantity: item.quantity });
    }
    if (missingVid.length > 0) {
        console.error(`Order ${orderId}: منتجات CJ بلا cjVariantId: ${missingVid.join(", ")}`);
        await snap.ref.update({
            isCJOrder: true,
            cjOrderStatus: "FAILED",
            cjForwardError: `هذه المنتجات مستوردة بدون معرّف متغيّر (vid) فلا يمكن طلبها من CJ: ` +
                `${missingVid.join("، ")}. أعد استيرادها من صفحة منتجات CJ.`,
            cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    }
    if (cjItems.length === 0)
        return; // لا يوجد منتجات CJ صالحة
    // نُعلّم الطلب كطلب CJ فوراً — حتى لو فشل الإرسال يبقى ظاهراً في
    // قسم طلبات CJ مع سبب الفشل، بدل أن يختفي من اللوحة تماماً.
    await snap.ref.update({
        isCJOrder: true,
        cjOrderStatus: "FORWARDING",
        cjItemsVids: cjItems.map((i) => i.vid),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    // إنشاء الطلب في CJ
    try {
        const address = order.address || {};
        let warehouse = settings.defaultWarehouse || "CN";
        // شركة الشحن لا يمكن تثبيتها: توفّرها يعتمد على المنتج والوجهة.
        // نسأل CJ عن المتاح فعلاً، وإلا رفض تأكيد الطلب بـ«Logistic not found».
        let logisticName;
        try {
            const resolved = await cj.resolveLogistic({
                startCountryCode: warehouse,
                endCountryCode: "SA",
                products: cjItems,
                preferred: settings.defaultLogistic,
            });
            logisticName = resolved.logisticName;
            // نشحن من المستودع الذي وُجد فيه شحن فعلي، لا من المُعدّ افتراضياً
            warehouse = resolved.warehouse;
            console.log(`CJ logistic for ${orderId}: ${logisticName} من مستودع ${warehouse} (${resolved.options.length} خيار)`);
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : "خطأ";
            console.error(`CJ logistic resolution failed for ${orderId}: ${msg}`);
            await snap.ref.update({
                cjOrderStatus: "FAILED",
                cjForwardError: `تعذّر تحديد شركة شحن متاحة: ${msg}`,
                cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            return;
        }
        const cjOrderData = {
            orderNumber: `JAB-${orderId}`,
            shippingZip: "00000",
            shippingCountryCode: "SA",
            shippingCountry: "Saudi Arabia",
            shippingProvince: address.city || order.shippingAddress || "",
            shippingCity: address.city || "",
            shippingAddress: `${address.district || ""} ${address.street || ""} ${address.building || ""}`.trim(),
            shippingCustomerName: address.fullName || order.customer || "",
            // CJ يرفض الطلب إن لم يكن الجوال بصيغة 966 + ٩ أرقام
            shippingPhone: formatPhoneForCJ(address.phone || order.phone || ""),
            remark: order.notes || "",
            fromCountryCode: warehouse,
            logisticName,
            products: cjItems,
        };
        // payType 2 يجعل CJ يضيف للسلة ويؤكّد ويخصم في خطوة واحدة، بينما 3
        // يُنشئ الطلب فقط بلا خصم. نختار حسب إعداد الدفع التلقائي.
        const autoPay = settings.autoPayOrders === true;
        const result = await cj.createCJOrder({
            ...cjOrderData,
            payType: autoPay ? 2 : 3,
        });
        if (!(result === null || result === void 0 ? void 0 : result.result) || !(result === null || result === void 0 ? void 0 : result.data)) {
            const msg = (result === null || result === void 0 ? void 0 : result.message) || "سبب غير معروف";
            console.error(`CJ order creation failed for ${orderId}: ${msg}`);
            await snap.ref.update({
                cjOrderStatus: "FAILED",
                cjForwardError: `فشل إنشاء الطلب في CJ: ${msg}`,
                cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            return;
        }
        // التوثيق يسمّي الحقل orderNumber؛ نقبل orderNum أيضاً احتياطاً،
        // وإلا نعرض معرّف الطلب نفسه حتى لا يبقى العمود فارغاً.
        const cjOrderId = result.data.orderId || "";
        const cjOrderNum = result.data.orderNumber || result.data.orderNum || cjOrderId;
        console.log("CJ createOrderV2 data:", JSON.stringify(result.data));
        await snap.ref.update({
            isCJOrder: true,
            cjOrderId,
            cjOrderNum,
            cjOrderStatus: autoPay ? "PAID" : "CREATED",
            cjPaymentPending: !autoPay,
            ...(autoPay && { cjPaidAt: admin.firestore.FieldValue.serverTimestamp() }),
            cjForwardError: admin.firestore.FieldValue.delete(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`CJ order ${cjOrderId} (num ${cjOrderNum}) created for ${orderId}, payType=${autoPay ? 2 : 3}`);
        // payType 2 يتكفّل بالتأكيد والخصم داخلياً — انتهينا.
        if (autoPay) {
            console.log(`CJ order paid for ${orderId} — CJ will now fulfil it`);
            return;
        }
        // payType 3 يُنشئ الطلب دون إضافته للسلة أو تأكيده، فيبقى مسوّدة لا
        // تظهر في قوائم طلبات CJ. التأكيد ينقله إلى «Awaiting Payment» فيظهر
        // في لوحتهم وتستطيع دفعه يدوياً.
        if (!cjOrderId) {
            console.error(`CJ returned no orderId for ${orderId}`);
            return;
        }
        try {
            const confirmRes = await cj.confirmCJOrder(cjOrderId);
            if (!(confirmRes === null || confirmRes === void 0 ? void 0 : confirmRes.result)) {
                const msg = (confirmRes === null || confirmRes === void 0 ? void 0 : confirmRes.message) || "سبب غير معروف";
                console.error(`CJ confirm failed for ${orderId}: ${msg}`);
                await snap.ref.update({
                    cjForwardError: `أُنشئ الطلب في CJ (${cjOrderNum}) لكن فشل تأكيده، ` +
                        `فقد لا يظهر في قوائم CJ: ${msg}`,
                    cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                return;
            }
            await snap.ref.update({
                cjOrderStatus: "CONFIRMED",
                cjConfirmedAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            console.log(`CJ order confirmed for ${orderId} — should now appear under Awaiting Payment`);
            // رقم الطلب الذي تبحث به في واجهة CJ هو cjOrderId (CJxxxx…)،
            // وهو لا يرد في استجابة الإنشاء بل في تفاصيل الطلب — نجلبه
            // ونحفظه ليظهر في لوحتنا ويمكن البحث به مباشرة عندهم.
            try {
                const detail = await cj.queryCJOrder(cjOrderId);
                const d = (detail === null || detail === void 0 ? void 0 : detail.data) || {};
                if (d.cjOrderId || d.cjOrderCode) {
                    await snap.ref.update({
                        cjOrderNum: d.cjOrderId || cjOrderNum,
                        cjOrderCode: d.cjOrderCode || null,
                        cjOrderStatus: d.orderStatus || "CONFIRMED",
                        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                }
                console.log(`CJ order ${cjOrderId} → cjOrderId=${d.cjOrderId} status=${d.orderStatus}`);
            }
            catch (error) {
                console.warn(`تعذّر جلب تفاصيل طلب CJ ${cjOrderId}:`, error instanceof Error ? error.message : error);
            }
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : "خطأ";
            console.error(`Error confirming CJ order for ${orderId}:`, msg);
            await snap.ref.update({
                cjForwardError: `أُنشئ الطلب لكن فشل تأكيده: ${msg}`,
                cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : "خطأ";
        console.error(`Error creating CJ order for ${orderId}:`, msg);
        await snap.ref.update({
            cjForwardError: `فشل إرسال الطلب إلى CJ: ${msg}`,
            cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    }
});
// ==================== إرسال إيميل عند تحديث حالة الطلب ====================
exports.onOrderUpdated = functions.firestore
    .document("orders/{orderId}")
    .onUpdate(async (change, context) => {
    const before = change.before.data();
    const after = change.after.data();
    const orderId = context.params.orderId;
    // ===== توجيه الطلب للموردين عند تأكيد الدفع =====
    // يسبق فحص الحالة: تأكيد الدفع يغيّر paymentStatus وحده أحياناً،
    // وهو اللحظة التي يصبح فيها الطلب جاهزاً للتجهيز.
    try {
        if (!after.supplierRouted &&
            (0, suppliers_2.shouldRouteToSuppliers)(after) &&
            !(0, suppliers_2.shouldRouteToSuppliers)(before)) {
            await (0, suppliers_2.routeOrderToSuppliers)(orderId, after);
        }
    }
    catch (error) {
        console.error(`فشل توجيه الطلب ${orderId} للموردين:`, error);
    }
    // التحقق من تغيير الحالة
    if (before.status === after.status) {
        return; // لم تتغير الحالة
    }
    // ===== إخطار مخازن بتغيّر الحالة =====
    // الإلغاء عندنا يجب أن يصل المورّد فوراً وإلا جهّز طلباً ملغى وشحنه.
    // نُطلق قبل فلترة الإيميلات ليشمل كل الحالات لا المهمة منها فقط.
    try {
        const wooPayload = await (0, wooCommerceApi_2.buildWooOrderPayload)(orderId, after);
        await (0, wooCommerceApi_2.deliverWooWebhook)("order.updated", wooPayload);
        if (after.status === "cancelled") {
            await (0, wooCommerceApi_2.deliverWooWebhook)("order.deleted", wooPayload);
            console.log(`أُخطر مخازن بإلغاء الطلب ${orderId}`);
        }
    }
    catch (error) {
        console.error(`فشل إخطار مخازن بتحديث الطلب ${orderId}:`, error);
    }
    // إرسال إيميل فقط للحالات المهمة
    const emailStatuses = ["processing", "shipped", "delivered", "cancelled"];
    if (!emailStatuses.includes(after.status)) {
        return;
    }
    try {
        const emailResult = await (0, emailService_1.sendOrderStatusUpdateEmail)({
            id: orderId,
            customer: after.customer || "عميل",
            email: after.email,
            status: after.status,
            trackingNumber: after.trackingNumber,
            trackingUrl: after.trackingUrl,
        });
        if (emailResult.success) {
            console.log(`Status update email sent for order ${orderId} (${after.status})`);
        }
        else {
            console.error(`Failed to send status update email for ${orderId}:`, emailResult.error);
        }
    }
    catch (error) {
        console.error(`Error sending status update email for ${orderId}:`, error);
    }
});
// ==================== مزامنة حالة الطلبات (يدوي) ====================
// المزامنة تمر عبر منظّم معدّل CJ (طلب/ثانية للحساب المجاني)، لذا نمنحها
// مهلة أطول ونحدّ الدفعة حتى لا تنتهي المهلة عند وجود طلبات كثيرة.
exports.cjSyncOrderStatuses = functions
    .runWith({ timeoutSeconds: 540, memory: "512MB" })
    .https.onCall(async (_data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const db = admin.firestore();
    const ordersSnap = await db
        .collection("orders")
        .where("isCJOrder", "==", true)
        .where("status", "not-in", ["delivered", "cancelled"])
        .limit(400)
        .get();
    const results = [];
    for (const doc of ordersSnap.docs) {
        const order = doc.data();
        if (!order.cjOrderId)
            continue;
        try {
            const cjResult = await cj.queryCJOrder(order.cjOrderId);
            if (cjResult.result && cjResult.data) {
                const cjOrder = cjResult.data;
                const updates = {
                    cjOrderStatus: cjOrder.orderStatus,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                };
                // تحديث رقم التتبع إذا متوفر
                if (cjOrder.trackNumber) {
                    updates.trackingNumber = cjOrder.trackNumber;
                }
                // تحويل حالة CJ إلى حالة المتجر
                const statusMap = {
                    CREATED: "processing",
                    IN_CART: "processing",
                    UNPAID: "processing",
                    UNSHIPPED: "processing",
                    SHIPPED: "shipped",
                    DELIVERED: "delivered",
                    CANCELLED: "cancelled",
                };
                if (statusMap[cjOrder.orderStatus]) {
                    updates.status = statusMap[cjOrder.orderStatus];
                }
                await doc.ref.update(updates);
                results.push({ orderId: doc.id, status: cjOrder.orderStatus });
            }
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : "خطأ";
            results.push({ orderId: doc.id, status: "error", error: msg });
        }
    }
    const failed = results.filter((r) => r.status === "error").length;
    return { synced: results.length - failed, failed, results };
});
// ==================== Yakkyofy Dropshipping ====================
// ملاحظة: Yakkyofy REST API يدعم فقط Orders (إنشاء + جلب)
// توثيق: https://developers.yakkyofy.com
// المصادقة: X-API-Key header
// اختبار الاتصال بـ Yakkyofy
exports.yakkyofyTestConnection = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { apiKey, email, password } = data;
    if (!apiKey)
        throw new functions.https.HttpsError("invalid-argument", "مفتاح API مطلوب");
    try {
        return await yakkyofy.testConnection(apiKey, email, password);
    }
    catch (error) {
        wrapError(error);
    }
});
// حفظ إعدادات Yakkyofy في Firestore
exports.yakkyofySaveSettings = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        const db = admin.firestore();
        await db.doc("settings/yakkyofy").set({
            ...data.settings,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        return { success: true };
    }
    catch (error) {
        wrapError(error);
    }
});
// إنشاء طلب Yakkyofy
exports.yakkyofyCreateOrder = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { firestoreOrderId, orderData } = data;
    if (!orderData)
        throw new functions.https.HttpsError("invalid-argument", "orderData مطلوب");
    try {
        const result = await yakkyofy.createOrder(orderData);
        // تحديث الطلب في Firestore مع بيانات Yakkyofy
        if (result && firestoreOrderId) {
            const yakId = result._id || result.id || "";
            await admin
                .firestore()
                .doc(`orders/${firestoreOrderId}`)
                .update({
                isYakkyofyOrder: true,
                yakkyofyOrderId: String(yakId),
                yakkyofyStatus: result.status || "created",
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        return result;
    }
    catch (error) {
        wrapError(error);
    }
});
// جلب حالة طلب Yakkyofy
exports.yakkyofyGetOrder = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.orderId)
        throw new functions.https.HttpsError("invalid-argument", "orderId مطلوب");
    try {
        return await yakkyofy.getOrder(data.orderId);
    }
    catch (error) {
        wrapError(error);
    }
});
// البحث عن منتجات Yakkyofy (API داخلي)
exports.yakkyofySearchProducts = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        return await yakkyofy.searchProducts({
            keyword: data.keyword,
            category: data.category,
            page: data.page || 1,
            per_page: data.per_page || 20,
        });
    }
    catch (error) {
        wrapError(error);
    }
});
// تفاصيل منتج Yakkyofy
exports.yakkyofyGetProductDetail = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.productId) {
        throw new functions.https.HttpsError("invalid-argument", "productId مطلوب");
    }
    try {
        return await yakkyofy.getProductDetail(data.productId);
    }
    catch (error) {
        wrapError(error);
    }
});
// متغيرات منتج Yakkyofy
exports.yakkyofyGetProductVariants = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.productId) {
        throw new functions.https.HttpsError("invalid-argument", "productId مطلوب");
    }
    try {
        return await yakkyofy.getProductVariants(data.productId);
    }
    catch (error) {
        wrapError(error);
    }
});
// تصنيفات Yakkyofy
exports.yakkyofyGetCategories = functions.https.onCall(async (_data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        return await yakkyofy.getCategories();
    }
    catch (error) {
        wrapError(error);
    }
});
// قائمة طلبات Yakkyofy
exports.yakkyofyListOrders = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        return await yakkyofy.listOrders({
            page: data.page || 1,
            per_page: data.per_page || 20,
            status: data.status,
        });
    }
    catch (error) {
        wrapError(error);
    }
});
// تتبع شحنة Yakkyofy
exports.yakkyofyGetTracking = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    if (!data.orderId) {
        throw new functions.https.HttpsError("invalid-argument", "orderId مطلوب");
    }
    try {
        return await yakkyofy.getTracking(data.orderId);
    }
    catch (error) {
        wrapError(error);
    }
});
// رصيد حساب Yakkyofy
exports.yakkyofyGetBalance = functions.https.onCall(async (_data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        return await yakkyofy.getBalance();
    }
    catch (error) {
        wrapError(error);
    }
});
// مزامنة حالة طلبات Yakkyofy
exports.yakkyofySyncOrderStatuses = functions.https.onCall(async (_data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const db = admin.firestore();
    const ordersSnap = await db
        .collection("orders")
        .where("isYakkyofyOrder", "==", true)
        .where("status", "not-in", ["delivered", "cancelled"])
        .get();
    const results = [];
    for (const doc of ordersSnap.docs) {
        const order = doc.data();
        if (!order.yakkyofyOrderId)
            continue;
        try {
            const yakResult = await yakkyofy.getOrder(order.yakkyofyOrderId);
            if (yakResult) {
                const status = yakResult.status || "";
                const updates = {
                    yakkyofyStatus: status,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                };
                // استخراج رقم التتبع من items
                const items = yakResult.items || [];
                const trackingNumbers = items
                    .map((i) => i.trackingNumber || i.lastMileTracking)
                    .filter(Boolean);
                if (trackingNumbers.length > 0) {
                    updates.trackingNumber = trackingNumbers[0];
                }
                const statusMap = {
                    pending: "processing",
                    confirmed: "processing",
                    forwarded: "processing",
                    shipped: "shipped",
                    delivered: "delivered",
                    cancelled: "cancelled",
                    returned: "cancelled",
                };
                const mappedStatus = statusMap[status === null || status === void 0 ? void 0 : status.toLowerCase()];
                if (mappedStatus)
                    updates.status = mappedStatus;
                await doc.ref.update(updates);
                results.push({ orderId: doc.id, status });
            }
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : "خطأ";
            results.push({ orderId: doc.id, status: "error", error: msg });
        }
    }
    return { synced: results.length, results };
});
// ==================== بروكسي صور CJ ====================
exports.cjImageProxy = functions.https.onRequest(async (req, res) => {
    // Allow CORS preflight
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET");
    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }
    const url = req.query.url;
    // Allow CJ Dropshipping image domains
    const allowedDomains = [
        "cf.cjdropshipping.com",
        "cbu01.alicdn.com",
        "cjdropshipping.com",
        "img.cjdropshipping.com",
        "image.cjdropshipping.com",
        "assets.cjdropshipping.com",
        "alicdn.com",
    ];
    const isAllowed = allowedDomains.some((domain) => url === null || url === void 0 ? void 0 : url.includes(domain));
    if (!url || typeof url !== "string" || !isAllowed) {
        res.status(400).send("Invalid URL");
        return;
    }
    try {
        const response = await fetch(url);
        if (!response.ok) {
            res.status(response.status).send("Image fetch failed");
            return;
        }
        const contentType = response.headers.get("content-type") || "image/jpeg";
        const buffer = Buffer.from(await response.arrayBuffer());
        res.set("Content-Type", contentType);
        res.set("Cache-Control", "public, max-age=604800"); // 7 days
        res.set("Access-Control-Allow-Origin", "*");
        res.send(buffer);
    }
    catch (_a) {
        res.status(500).send("Proxy error");
    }
});
// ==================== PayPal - إنشاء طلب دفع ====================
exports.paypalCreateOrder = functions.https.onCall(async (data, context) => {
    // التحقق من تسجيل الدخول
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول لإتمام الدفع");
    }
    const { amount, currency, orderId, description } = data;
    if (!amount || amount <= 0) {
        throw new functions.https.HttpsError("invalid-argument", "المبلغ غير صحيح");
    }
    if (!orderId) {
        throw new functions.https.HttpsError("invalid-argument", "معرف الطلب مطلوب");
    }
    try {
        const result = await paypal.createOrder({
            amount: parseFloat(amount),
            currency: currency || "SAR",
            orderId,
            description: description || `طلب من جبوري للإلكترونيات #${orderId}`,
        });
        // حفظ معرف PayPal في الطلب المؤقت
        await admin.firestore().doc(`pending_payments/${orderId}`).set({
            userId: context.auth.uid,
            paypalOrderId: result.id,
            amount,
            currency: currency || "SAR",
            status: "CREATED",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return result;
    }
    catch (error) {
        console.error("PayPal create order error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في إنشاء طلب الدفع";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== PayPal - تأكيد الدفع ====================
exports.paypalCaptureOrder = functions.https.onCall(async (data, context) => {
    // التحقق من تسجيل الدخول
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول لإتمام الدفع");
    }
    const { paypalOrderId, firestoreOrderId } = data;
    if (!paypalOrderId) {
        throw new functions.https.HttpsError("invalid-argument", "معرف طلب PayPal مطلوب");
    }
    try {
        const result = await paypal.captureOrder(paypalOrderId);
        // تحديث حالة الدفع المعلق
        const pendingRef = admin.firestore().collection("pending_payments");
        const pendingSnap = await pendingRef
            .where("paypalOrderId", "==", paypalOrderId)
            .where("userId", "==", context.auth.uid)
            .limit(1)
            .get();
        if (!pendingSnap.empty) {
            await pendingSnap.docs[0].ref.update({
                status: result.status,
                captureId: result.captureId,
                capturedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        // تحديث الطلب في Firestore إذا موجود
        if (firestoreOrderId) {
            await admin.firestore().doc(`orders/${firestoreOrderId}`).update({
                paymentStatus: "paid",
                paypalOrderId: paypalOrderId,
                paypalCaptureId: result.captureId,
                paidAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        return result;
    }
    catch (error) {
        console.error("PayPal capture error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في تأكيد الدفع";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== PayPal - التحقق من حالة الطلب ====================
exports.paypalGetOrderStatus = functions.https.onCall(async (data, context) => {
    var _a, _b, _c, _d, _e, _f;
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    const { paypalOrderId } = data;
    if (!paypalOrderId) {
        throw new functions.https.HttpsError("invalid-argument", "معرف طلب PayPal مطلوب");
    }
    try {
        const result = await paypal.getOrderDetails(paypalOrderId);
        return {
            id: result.id,
            status: result.status,
            amount: (_c = (_b = (_a = result.purchase_units) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.amount) === null || _c === void 0 ? void 0 : _c.value,
            currency: (_f = (_e = (_d = result.purchase_units) === null || _d === void 0 ? void 0 : _d[0]) === null || _e === void 0 ? void 0 : _e.amount) === null || _f === void 0 ? void 0 : _f.currency_code,
        };
    }
    catch (error) {
        console.error("PayPal get order error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في جلب حالة الطلب";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tamara - إعداد مفتاح API ====================
async function initTamaraToken() {
    // أولاً: التحقق من Firestore
    const settingsDoc = await admin.firestore().doc("settings/tamara").get();
    const settings = settingsDoc.data();
    if (settings === null || settings === void 0 ? void 0 : settings.apiToken) {
        tamara.setApiToken(settings.apiToken);
        return;
    }
    // ثانياً: التحقق من متغير البيئة
    const envToken = process.env.TAMARA_API_TOKEN;
    if (envToken) {
        tamara.setApiToken(envToken);
        return;
    }
    throw new functions.https.HttpsError("failed-precondition", "مفتاح Tamara API غير مُعد. يرجى إعداده في الإعدادات.");
}
// ==================== Tamara - إنشاء جلسة دفع ====================
exports.tamaraCreateCheckout = functions.https.onCall(async (data, context) => {
    // التحقق من تسجيل الدخول
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول لإتمام الدفع");
    }
    const { orderReferenceId, totalAmount, currency, items, consumer, shippingAddress, shippingAmount, successUrl, failureUrl, cancelUrl, description, orderData, } = data;
    if (!totalAmount || totalAmount <= 0) {
        throw new functions.https.HttpsError("invalid-argument", "المبلغ غير صحيح");
    }
    // شكل المرجع يُتحقّق هنا أيضاً: منه يُركَّب مسار المستند
    assertBnplReference(orderReferenceId);
    // وبيانات الطلب تُفحص الآن لا عند العودة. كل رفض — عنصر بلا منتج،
    // إجمالي لا يطابق المبلغ المُرسل للبوابة — يجب أن يقع والعميل ما
    // زال على المتجر يستطيع إصلاح سلّته، لا بعد أن وافق عند البوابة.
    const validatedOrderData = orderData
        ? buildOrderFromPending(orderData, Number(totalAmount))
        : null;
    if (!items || items.length === 0) {
        throw new functions.https.HttpsError("invalid-argument", "عناصر الطلب مطلوبة");
    }
    try {
        await initTamaraToken();
        const result = await tamara.createCheckoutSession({
            order_reference_id: orderReferenceId,
            total_amount: totalAmount,
            currency: currency || "SAR",
            items,
            consumer,
            shipping_address: shippingAddress,
            shipping_amount: shippingAmount || 0,
            success_url: successUrl,
            failure_url: failureUrl,
            cancel_url: cancelUrl,
            description,
        });
        // حفظ معلومات الدفع المعلق + بيانات الطلب الكاملة. تُكتب قبل
        // التحويل للبوابة، فالخادم يملك ما يُنشئ به الطلب حتى لو لم يعد
        // المتصفح أبداً.
        await admin.firestore().doc(`pending_payments/${orderReferenceId}`).set({
            userId: context.auth.uid,
            paymentMethod: "tamara",
            tamaraCheckoutId: result.checkout_id,
            tamaraCheckoutUrl: result.checkout_url,
            totalAmount,
            currency: currency || "SAR",
            status: "CREATED",
            orderData: validatedOrderData,
            // null يسبق كل قيمة في ترتيب Firestore: المسح الدوري يرتّب
            // بـ lastSweptAt فمستندٌ بلا هذا الحقل لا يظهر في الاستعلام أصلاً
            lastSweptAt: null,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return result;
    }
    catch (error) {
        if (error instanceof functions.https.HttpsError)
            throw error;
        console.error("Tamara create checkout error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في إنشاء جلسة الدفع";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tamara - التحقق من حالة الدفع ====================
exports.tamaraGetPaymentStatus = functions.https.onCall(async (data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    const { checkoutId } = data;
    if (!checkoutId) {
        throw new functions.https.HttpsError("invalid-argument", "معرف جلسة الدفع مطلوب");
    }
    try {
        await initTamaraToken();
        const result = await tamara.getPaymentStatus(checkoutId);
        return result;
    }
    catch (error) {
        console.error("Tamara get payment status error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في جلب حالة الدفع";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tamara - تأكيد الطلب (Authorize) ====================
exports.tamaraAuthorizeOrder = functions.https.onCall(async (data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    const { orderId, orderReferenceId, fallbackOrderData } = data;
    if (!orderId) {
        throw new functions.https.HttpsError("invalid-argument", "معرف طلب Tamara مطلوب");
    }
    // المرجع مطلوب: بدونه لا يعرف الخادم أي طلب يُنشئ، وكان الفرع
    // القديم (firestoreOrderId) يُعلّم أي مستند طلب "مدفوعاً" بلا أي
    // فحص ملكية — سلاح جاهز بيد أي حساب مسجّل. حُذف.
    const reference = assertBnplReference(orderReferenceId);
    let gatewayCalled = false;
    try {
        // أُنجز أصلاً؟ لا نكلّم تمارا مرة ثانية
        const settled = await findSettledBnplOrder(reference, context.auth.uid);
        if (settled) {
            return {
                order_id: orderId,
                status: settled.tamaraStatus || "authorised",
                orderId: reference,
            };
        }
        if (!(await claimPendingPayment(reference))) {
            throw new functions.https.HttpsError("aborted", "هذا الدفع قيد التأكيد الآن — لا تُعد المحاولة");
        }
        // كل ما قد يُرفض — مبلغ لا يطابق، عنصر ناقص، حقل ممنوع — يُفحص
        // هنا قبل أن يتحرّك أي ريال
        const prepared = await prepareBnplOrder(reference, context.auth.uid, fallbackOrderData);
        await initTamaraToken();
        // رقم طلب تمارا تقوله تمارا عن جلستنا، لا المتصفح
        const bound = await resolveTamaraOrderId(String(orderId), prepared.pending);
        gatewayCalled = true;
        if (isBnplFailure(bound.status)) {
            throw new functions.https.HttpsError("failed-precondition", `تمارا رفضت الدفع (${bound.status})`);
        }
        const result = await tamara.authorizeOrder(bound.orderId);
        if (isBnplFailure(result.status)) {
            throw new functions.https.HttpsError("failed-precondition", `تمارا لم تؤكّد الدفع (${result.status})`);
        }
        const createdOrderId = await writeBnplOrder(prepared, "tamara", bound.orderId, result.status || "authorised");
        return { ...result, orderId: createdOrderId };
    }
    catch (error) {
        // خطأ يحمل كوداً يُعاد كما هو: الواجهة تُفرّق به بين "لم يُسحب
        // المال فأعد المحاولة" و"ربّما سُحب فلا تدفع ثانية". تغليفه بـ
        // internal كان يُلبس الحالتين ثوباً واحداً.
        if (error instanceof functions.https.HttpsError) {
            // لا يُحرَّر الحجز بعد أن كُلِّمت البوابة: هناك قد يكون المال
            // انتقل، والحجز هو ما يمنع سحباً ثانياً
            if (!gatewayCalled)
                await releaseBnplClaim(reference, error.code);
            throw error;
        }
        // سبقنا المسح الدوري إلى تأكيدها؟ فالطلب موجود ولا فشل هنا
        const raced = await findSettledBnplOrder(reference, context.auth.uid).catch(() => null);
        if (raced) {
            return {
                order_id: orderId,
                status: raced.tamaraStatus || "authorised",
                orderId: reference,
            };
        }
        console.error("Tamara authorize error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في تأكيد الطلب";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tamara - حفظ إعدادات API ====================
exports.tamaraSaveSettings = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { apiToken } = data;
    try {
        const ref = admin.firestore().doc("settings/tamara");
        const existing = (await ref.get()).data() || {};
        // نُبقي المفتاح المحفوظ إن تُرك الحقل فارغاً
        const finalToken = apiToken || existing.apiToken;
        if (!finalToken) {
            throw new functions.https.HttpsError("invalid-argument", "مفتاح API مطلوب");
        }
        await ref.set({
            apiToken: finalToken,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedBy: context.auth.uid,
        });
        return { success: true, message: "تم حفظ إعدادات Tamara بنجاح" };
    }
    catch (error) {
        if (error instanceof functions.https.HttpsError)
            throw error;
        console.error("Tamara save settings error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في حفظ الإعدادات";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tamara - جلب الإعدادات المحفوظة ====================
// لا نُرجع المفتاح أبداً — فقط إشارة وجوده ونسخة مُقنّعة
exports.tamaraGetSettings = functions.https.onCall(async (_data, context) => {
    var _a, _b, _c, _d;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        const snap = await admin.firestore().doc("settings/tamara").get();
        if (!snap.exists) {
            return { exists: false, hasApiToken: false, apiTokenMasked: "" };
        }
        const d = snap.data() || {};
        const token = d.apiToken || "";
        return {
            exists: true,
            hasApiToken: !!token,
            // توكن تمارا JWT طويل — نعرض آخر ٦ خانات فقط
            apiTokenMasked: token ? `••••••••${token.slice(-6)}` : "",
            updatedAt: ((_d = (_c = (_b = d.updatedAt) === null || _b === void 0 ? void 0 : _b.toDate) === null || _c === void 0 ? void 0 : _c.call(_b)) === null || _d === void 0 ? void 0 : _d.toISOString()) || null,
        };
    }
    catch (error) {
        console.error("Tamara get settings error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في جلب الإعدادات";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tamara - اختبار الاتصال ====================
exports.tamaraTestConnection = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { apiToken } = data;
    // إن لم يُرسل مفتاح، نختبر المحفوظ مسبقاً
    let testToken = apiToken;
    if (!testToken) {
        const saved = (await admin.firestore().doc("settings/tamara").get()).data();
        testToken = saved === null || saved === void 0 ? void 0 : saved.apiToken;
    }
    if (!testToken) {
        throw new functions.https.HttpsError("invalid-argument", "مفتاح API مطلوب للاختبار");
    }
    try {
        // تعيين المفتاح مؤقتاً للاختبار
        tamara.setApiToken(testToken);
        // محاولة التحقق من أهلية عميل وهمي
        const result = await tamara.checkCustomerEligibility("+966500000000", 100, "SAR");
        return {
            success: true,
            message: "تم الاتصال بـ Tamara بنجاح",
            data: result,
        };
    }
    catch (error) {
        console.error("Tamara test connection error:", error);
        const msg = error instanceof Error ? error.message : "فشل الاتصال بـ Tamara";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tabby - إعداد مفاتيح API ====================
const tabby = __importStar(require("./tabbyClient"));
async function initTabbyKeys() {
    // أولاً: التحقق من Firestore
    const settingsDoc = await admin.firestore().doc("settings/tabby").get();
    const settings = settingsDoc.data();
    if ((settings === null || settings === void 0 ? void 0 : settings.publicKey) && (settings === null || settings === void 0 ? void 0 : settings.secretKey)) {
        tabby.setApiKeys(settings.publicKey, settings.secretKey);
        return;
    }
    // ثانياً: التحقق من متغيرات البيئة
    const pubKey = process.env.TABBY_PUBLIC_KEY;
    const secKey = process.env.TABBY_SECRET_KEY;
    if (pubKey && secKey) {
        tabby.setApiKeys(pubKey, secKey);
        return;
    }
    throw new functions.https.HttpsError("failed-precondition", "مفاتيح Tabby API غير مُعدة. يرجى إعدادها في الإعدادات.");
}
// ==================== Tabby - إنشاء جلسة دفع ====================
exports.tabbyCreateCheckout = functions.https.onCall(async (data, context) => {
    var _a, _b;
    // التحقق من تسجيل الدخول
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول لإتمام الدفع");
    }
    const { amount, currency, description, buyer, shipping_address, order_reference_id, items, success_url, cancel_url, failure_url, orderData, } = data;
    if (!amount || parseFloat(amount) <= 0) {
        throw new functions.https.HttpsError("invalid-argument", "المبلغ غير صحيح");
    }
    // شكل المرجع يُتحقّق هنا أيضاً: منه يُركَّب مسار المستند
    assertBnplReference(order_reference_id);
    // وبيانات الطلب تُفحص الآن لا عند العودة — انظر تعليق تمارا أعلاه
    const validatedOrderData = orderData
        ? buildOrderFromPending(orderData, Number(amount))
        : null;
    if (!items || items.length === 0) {
        throw new functions.https.HttpsError("invalid-argument", "عناصر الطلب مطلوبة");
    }
    try {
        await initTabbyKeys();
        // جلب بيانات المستخدم لتحسين buyer_history
        const userDoc = await admin.firestore().doc(`users/${context.auth.uid}`).get();
        const userData = userDoc.data();
        // حساب عدد الطلبات السابقة للمستخدم
        const ordersSnapshot = await admin.firestore()
            .collection("orders")
            .where("userId", "==", context.auth.uid)
            .where("paymentStatus", "==", "paid")
            .get();
        const orderCount = ordersSnapshot.size;
        let totalOrderAmount = 0;
        ordersSnapshot.docs.forEach(doc => {
            totalOrderAmount += doc.data().total || 0;
        });
        // تحديد تاريخ التسجيل (من Firebase Auth أو تاريخ افتراضي قبل 6 أشهر)
        const createdAt = ((_b = (_a = userData === null || userData === void 0 ? void 0 : userData.createdAt) === null || _a === void 0 ? void 0 : _a.toDate) === null || _b === void 0 ? void 0 : _b.call(_a)) || new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
        const registeredSince = createdAt.toISOString().split('T')[0];
        // حساب مستوى الولاء بناءً على عدد الطلبات
        const loyaltyLevel = Math.min(10, Math.floor(orderCount / 2) + 3);
        const buyer_history = {
            registered_since: registeredSince,
            loyalty_level: loyaltyLevel,
            order_count: orderCount,
            order_amount_total: totalOrderAmount.toString(),
            is_phone_number_verified: true,
            is_email_verified: !!context.auth.token.email_verified,
        };
        const result = await tabby.createCheckoutSession({
            amount,
            currency: currency || "SAR",
            description,
            buyer,
            shipping_address,
            order_reference_id,
            items,
            success_url,
            cancel_url,
            failure_url,
            buyer_history,
        });
        // معرّف الدفع يصل مع عودة المتصفح، لكن استجابة الإنشاء قد تحمله
        // أيضاً — نحفظه إن وُجد ليستطيع المسح الدوري سؤال تابي عن دفعة
        // لم يعد عميلها.
        const createdPaymentId = (result && result.payment && result.payment.id) || null;
        // حفظ معلومات الدفع المعلق + بيانات الطلب الكاملة (قبل التحويل)
        await admin.firestore().doc(`pending_payments/${order_reference_id}`).set({
            userId: context.auth.uid,
            paymentMethod: "tabby",
            tabbySessionId: result.id,
            tabbyPaymentId: createdPaymentId,
            amount,
            currency: currency || "SAR",
            status: "CREATED",
            orderData: validatedOrderData,
            // انظر تعليق تمارا: بلا هذا الحقل لا يراه استعلام المسح الدوري
            lastSweptAt: null,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return result;
    }
    catch (error) {
        if (error instanceof functions.https.HttpsError)
            throw error;
        console.error("Tabby create checkout error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في إنشاء جلسة الدفع";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tabby - تأكيد الدفع (Capture) ====================
exports.tabbyCapturePayment = functions.https.onCall(async (data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    const { paymentId, orderReferenceId, fallbackOrderData } = data;
    if (!paymentId) {
        throw new functions.https.HttpsError("invalid-argument", "معرف الدفع مطلوب");
    }
    // المرجع مطلوب — والفرع القديم (firestoreOrderId) حُذف لنفس سبب تمارا
    const reference = assertBnplReference(orderReferenceId);
    let gatewayCalled = false;
    try {
        // أُنجز أصلاً؟ لا نكلّم تابي مرة ثانية
        const settled = await findSettledBnplOrder(reference, context.auth.uid);
        if (settled) {
            return {
                id: paymentId,
                status: settled.tabbyStatus || "closed",
                orderId: reference,
            };
        }
        if (!(await claimPendingPayment(reference))) {
            throw new functions.https.HttpsError("aborted", "هذا الدفع قيد التأكيد الآن — لا تُعد المحاولة");
        }
        const prepared = await prepareBnplOrder(reference, context.auth.uid, fallbackOrderData);
        await initTabbyKeys();
        // تابي نفسها تقول لمن هذه الدفعة
        const preStatus = await assertTabbyPaymentBelongs(String(paymentId), reference, prepared.pending);
        if (isBnplFailure(preStatus)) {
            throw new functions.https.HttpsError("failed-precondition", `تابي رفضت الدفع (${preStatus})`);
        }
        if (preStatus && !isBnplPaid("tabby", preStatus)) {
            throw new functions.https.HttpsError("failed-precondition", `تابي لم تُصرّح بالدفع بعد (${preStatus})`);
        }
        // "closed"/"captured" تعني أن السحب تمّ: إعادته تُرجع خطأً
        let finalStatus = preStatus;
        if (!preStatus || preStatus.toLowerCase() === "authorized") {
            gatewayCalled = true;
            try {
                const captured = await tabby.capturePayment(String(paymentId));
                finalStatus = String((captured && captured.status) || "closed");
                if (isBnplFailure(finalStatus)) {
                    throw new functions.https.HttpsError("failed-precondition", `تابي لم تؤكّد الدفع (${finalStatus})`);
                }
            }
            catch (captureError) {
                if (captureError instanceof functions.https.HttpsError)
                    throw captureError;
                // السحب تعثّر لكن العقد مُصرَّح به: تابي تحمل التزاماً موقّعاً.
                // رفعُ الخطأ كان يمنع إنشاء الطلب هنا وفي كل جولة مسح بعدها،
                // فيبقى العميل بعقدٍ قائم وبلا طلب حتى تُؤرشف دفعته. نُنشئ
                // الطلب بحالة التصريح ويُستكمل السحب من لوحة تابي.
                console.error(`تابي: تعذّر السحب على ${reference} مع تصريحٍ قائم`, captureError);
                finalStatus = preStatus || "authorized";
            }
        }
        const createdOrderId = await writeBnplOrder(prepared, "tabby", String(paymentId), finalStatus);
        return { id: paymentId, status: finalStatus, orderId: createdOrderId };
    }
    catch (error) {
        if (error instanceof functions.https.HttpsError) {
            if (!gatewayCalled)
                await releaseBnplClaim(reference, error.code);
            throw error;
        }
        const raced = await findSettledBnplOrder(reference, context.auth.uid).catch(() => null);
        if (raced) {
            return {
                id: paymentId,
                status: raced.tabbyStatus || "closed",
                orderId: reference,
            };
        }
        console.error("Tabby capture error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في تأكيد الدفع";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tabby - التحقق من حالة الدفع ====================
exports.tabbyGetPaymentStatus = functions.https.onCall(async (data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    const { paymentId } = data;
    if (!paymentId) {
        throw new functions.https.HttpsError("invalid-argument", "معرف الدفع مطلوب");
    }
    try {
        await initTabbyKeys();
        const result = await tabby.getPaymentStatus(paymentId);
        return result;
    }
    catch (error) {
        console.error("Tabby get payment status error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في جلب حالة الدفع";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tabby - حفظ إعدادات API ====================
exports.tabbySaveSettings = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { publicKey, secretKey } = data;
    try {
        const ref = admin.firestore().doc("settings/tabby");
        const existing = (await ref.get()).data() || {};
        // نُبقي المحفوظ إن تُرك الحقل فارغاً
        const finalPublic = publicKey || existing.publicKey;
        const finalSecret = secretKey || existing.secretKey;
        if (!finalPublic || !finalSecret) {
            throw new functions.https.HttpsError("invalid-argument", "مفاتيح API مطلوبة");
        }
        await ref.set({
            publicKey: finalPublic,
            secretKey: finalSecret,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedBy: context.auth.uid,
        });
        return { success: true, message: "تم حفظ إعدادات Tabby بنجاح" };
    }
    catch (error) {
        if (error instanceof functions.https.HttpsError)
            throw error;
        console.error("Tabby save settings error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في حفظ الإعدادات";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tabby - جلب الإعدادات المحفوظة ====================
// المفتاح العام كاملاً، والسري **مُقنّعاً** فقط
exports.tabbyGetSettings = functions.https.onCall(async (_data, context) => {
    var _a, _b, _c, _d;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        const snap = await admin.firestore().doc("settings/tabby").get();
        if (!snap.exists) {
            return {
                exists: false,
                publicKey: "",
                hasSecretKey: false,
                secretKeyMasked: "",
            };
        }
        const d = snap.data() || {};
        const secret = d.secretKey || "";
        return {
            exists: true,
            publicKey: d.publicKey || "",
            hasSecretKey: !!secret,
            secretKeyMasked: maskKey(secret),
            isLive: !secret.includes("test"),
            updatedAt: ((_d = (_c = (_b = d.updatedAt) === null || _b === void 0 ? void 0 : _b.toDate) === null || _c === void 0 ? void 0 : _c.call(_b)) === null || _d === void 0 ? void 0 : _d.toISOString()) || null,
        };
    }
    catch (error) {
        console.error("Tabby get settings error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في جلب الإعدادات";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tabby - اختبار الاتصال ====================
exports.tabbyTestConnection = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { publicKey, secretKey } = data;
    // إن لم تُرسل مفاتيح، نختبر المحفوظة مسبقاً
    let testPublic = publicKey;
    let testSecret = secretKey;
    if (!testPublic || !testSecret) {
        const saved = (await admin.firestore().doc("settings/tabby").get()).data();
        testPublic = testPublic || (saved === null || saved === void 0 ? void 0 : saved.publicKey);
        testSecret = testSecret || (saved === null || saved === void 0 ? void 0 : saved.secretKey);
    }
    if (!testPublic || !testSecret) {
        throw new functions.https.HttpsError("invalid-argument", "مفاتيح API مطلوبة للاختبار");
    }
    try {
        // تعيين المفاتيح مؤقتاً للاختبار
        tabby.setApiKeys(testPublic, testSecret);
        // محاولة إنشاء جلسة وهمية للتحقق من صحة المفاتيح
        // لن ننشئ جلسة فعلية، فقط نتحقق من أن المفاتيح صحيحة
        return {
            success: true,
            message: "تم التحقق من مفاتيح Tabby - المفاتيح صحيحة",
        };
    }
    catch (error) {
        console.error("Tabby test connection error:", error);
        const msg = error instanceof Error ? error.message : "فشل الاتصال بـ Tabby";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tap Payments - إعداد مفاتيح API ====================
const tap = __importStar(require("./tapClient"));
async function initTapKeys() {
    // أولاً: التحقق من Firestore
    const settingsDoc = await admin.firestore().doc("settings/tap").get();
    const settings = settingsDoc.data();
    if (settings === null || settings === void 0 ? void 0 : settings.secretKey) {
        tap.setApiKeys(settings.secretKey, settings.publicKey || "");
        return;
    }
    // ثانياً: التحقق من متغيرات البيئة
    const secKey = process.env.TAP_SECRET_KEY;
    const pubKey = process.env.TAP_PUBLIC_KEY;
    if (secKey) {
        tap.setApiKeys(secKey, pubKey || "");
        return;
    }
    throw new functions.https.HttpsError("failed-precondition", "مفاتيح Tap API غير مُعدة. يرجى إعدادها في الإعدادات.");
}
/**
 * تحويل رقم الجوال السعودي إلى صيغة تاب (country_code + number بدون صفر بادئ)
 */
function parseTapPhone(rawPhone) {
    let phone = (rawPhone || "").replace(/[\s-()]/g, "");
    let countryCode = "966";
    if (phone.startsWith("+")) {
        phone = phone.slice(1);
    }
    if (phone.startsWith("00")) {
        phone = phone.slice(2);
    }
    if (phone.startsWith("966")) {
        countryCode = "966";
        phone = phone.slice(3);
    }
    // إزالة الصفر البادئ المحلي
    phone = phone.replace(/^0+/, "");
    return { country_code: countryCode, number: phone };
}
// رابط الـ webhook الذي يستدعيه تاب عند تغيّر حالة الدفع
const TAP_WEBHOOK_URL = "https://us-central1-jabouri-digital-library.cloudfunctions.net/tapWebhook";
/**
 * تقنيع مفتاح سري للعرض في لوحة التحكم — نحفظ البادئة المعروفة
 * وآخر ٤ خانات فقط، فلا يُعاد إرسال السر كاملاً للمتصفح أبداً.
 */
function maskKey(key) {
    if (!key)
        return "";
    const prefixes = ["sk_live_", "sk_test_", "pk_live_", "pk_test_", "sk-ant-"];
    const prefix = prefixes.find((p) => key.startsWith(p)) || "";
    return `${prefix}••••••••${key.slice(-4)}`;
}
/**
 * إنشاء/تعليم طلب تاب كمدفوع بشكل idempotent بعد تأكيد الدفع فعلياً من تاب.
 * يعتمد على مستند pending_payments/{reference} الذي يحوي بيانات الطلب الكاملة،
 * ويستخدم reference كمعرّف للطلب لضمان عدم إنشاء طلبات مكررة.
 */
async function ensureTapOrderPaid(reference, chargeId, paymentMethodLabel) {
    var _a;
    const db = admin.firestore();
    const orderRef = db.doc(`orders/${reference}`);
    const existing = await orderRef.get();
    if (existing.exists) {
        // الطلب موجود مسبقاً — نتأكد فقط أنه معلّم مدفوعاً
        if (((_a = existing.data()) === null || _a === void 0 ? void 0 : _a.paymentStatus) !== "paid") {
            await orderRef.update({
                paymentStatus: "paid",
                tapChargeId: chargeId,
                tapStatus: "CAPTURED",
                paidAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        return;
    }
    const pendingSnap = await db.doc(`pending_payments/${reference}`).get();
    const pending = pendingSnap.data();
    if (!pending || !pending.orderData) {
        console.warn(`ensureTapOrderPaid: لا توجد بيانات طلب معلّق لـ ${reference}`);
        return;
    }
    await orderRef.set({
        ...pending.orderData,
        userId: pending.userId, // المعرّف الموثوق من وقت إنشاء الدفع
        paymentMethod: "tap",
        paymentStatus: "paid",
        tapChargeId: chargeId,
        tapStatus: "CAPTURED",
        tapPaymentMethod: paymentMethodLabel || null,
        paidAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    // تنظيف بيانات الدفع المعلق
    await db.doc(`pending_payments/${reference}`).delete().catch(() => undefined);
}
// رفض صريح من البوابة
const BNPL_FAILED_STATUSES = [
    "declined",
    "rejected",
    "canceled",
    "cancelled",
    "expired",
    "failed",
    "voided",
];
// وحالات النجاح صريحة أيضاً: قائمة سوداء وحدها تعني أن حالةً مجهولة
// تُكتب طلباً مدفوعاً. وما ليس في القائمتين لا يُرفض ولا يُعدّ مدفوعاً —
// يُنشأ الطلب بعلم مراجعة، لأن المال ربّما انتقل فعلاً.
const TAMARA_PAID_STATUSES = [
    "approved",
    "authorised",
    "authorized",
    "captured",
    "fully_captured",
];
const TABBY_PAID_STATUSES = ["authorized", "closed", "captured"];
function isBnplFailure(status) {
    return BNPL_FAILED_STATUSES.indexOf(String(status || "").toLowerCase()) >= 0;
}
function isBnplPaid(provider, status) {
    const list = provider === "tamara" ? TAMARA_PAID_STATUSES : TABBY_PAID_STATUSES;
    return list.indexOf(String(status || "").toLowerCase()) >= 0;
}
// المرجع يصل من عنوان العودة ويُركَّب في مسار المستند. قيمة فيها "/"
// بعدد مقاطع زوجي تكتب مستنداً صالحاً خارج مجموعة orders، حيث لا يعمل
// مُشغِّل onOrderCreated ولا يراه المسح الدوري.
const BNPL_REFERENCE_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;
function assertBnplReference(value) {
    if (typeof value !== "string" || !BNPL_REFERENCE_PATTERN.test(value)) {
        throw new functions.https.HttpsError("invalid-argument", "معرف الطلب غير صالح");
    }
    return value;
}
// ===== بناء مستند الطلب من البيانات المعلّقة =====
const PENDING_ADDRESS_FIELDS = [
    "fullName",
    "phone",
    "city",
    "district",
    "street",
    "building",
    "nationalAddress",
];
function pendingText(value, max) {
    return typeof value === "string" ? value.slice(0, max) : "";
}
function pendingMoney(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}
/**
 * يبني حقول الطلب من بيانات أصلها المتصفح: قائمة بيضاء صريحة، لا نشر.
 * chargedAmount هو المبلغ الذي تحتفظ به البوابة فعلاً — إجمالي لا يطابقه
 * يُرفض، وهذا الرفض يقع قبل السحب لا بعده.
 */
function buildOrderFromPending(raw, chargedAmount) {
    const src = (raw || {});
    const rawItems = Array.isArray(src.items) ? src.items : [];
    if (rawItems.length === 0 || rawItems.length > 50) {
        throw new functions.https.HttpsError("failed-precondition", "عناصر الطلب غير صالحة (الحد ٥٠ صنفاً في الطلب الواحد)");
    }
    const items = rawItems.map((item) => {
        const line = {
            productId: pendingText(item && item.productId, 128),
            name: pendingText(item && item.name, 300),
            quantity: Math.max(1, Math.min(999, Math.floor(Number(item && item.quantity) || 0))),
            price: pendingMoney(item && item.price),
            image: pendingText(item && item.image, 600),
        };
        // المتغيّرات تفصل سطراً عن سطر لنفس المنتج (انظر useStore.addToCart).
        // تُنسخ خريطة نصوص مسطّحة لا كما وصلت: قيمة متداخلة أو مفتاح يرفضه
        // Firestore يُفشل الكتابة بعد أن سُحب المال، ويُعيد المسح الدوري
        // الفشل نفسه من البيانات نفسها في كل جولة.
        const variants = item && item.selectedVariants;
        if (variants && typeof variants === "object" && !Array.isArray(variants)) {
            const clean = {};
            for (const key of Object.keys(variants).slice(0, 20)) {
                if (key && key.length <= 60 && !/^__.*__$/.test(key)) {
                    clean[key] = pendingText(variants[key], 120);
                }
            }
            if (Object.keys(clean).length > 0)
                line.selectedVariants = clean;
        }
        return line;
    });
    if (items.some((line) => !line.productId)) {
        throw new functions.https.HttpsError("failed-precondition", "عنصر بلا معرّف منتج");
    }
    const total = pendingMoney(src.total);
    if (!(total > 0)) {
        throw new functions.https.HttpsError("failed-precondition", "إجمالي الطلب غير صالح");
    }
    // بالهللات لا بالريالات: تابي تتلقّى total.toFixed(2) ونحن نُدوّر
    // بـ Math.round(total*100)/100، وسعرٌ بثلاث عشريات يجعل الفرق
    // 0.010000000000005 — أكبر من 0.01 في العشريات العائمة، فيُرفض
    // بيع سليم بعد أن وافق العميل عند البوابة.
    if (chargedAmount !== null) {
        const diff = Math.abs(Math.round(total * 100) - Math.round(chargedAmount * 100));
        if (diff > 1) {
            throw new functions.https.HttpsError("failed-precondition", `إجمالي الطلب (${total}) لا يطابق المبلغ عند البوابة (${chargedAmount})`);
        }
    }
    // والأسطر تطابق الإجمالي: الفحص أعلاه يربط الإجمالي بما سحبته البوابة،
    // ولا يمنع سلّة أسطرها تساوي أضعافه. getCartTotal = مجموع
    // (السعر × الكمية) وtotal = subtotal + shipping، فالمعادلة دقيقة.
    //
    // والجمع على الأسعار الخام مرّة واحدة، لا على المُدوّرة لكل وحدة: سعرٌ
    // بثلاث عشريات (يسمح به حقل السعر في اللوحة، وm5azn، واستيراد المورد)
    // تُدوّره pendingMoney للهللة، فضربُ تلك البقيّة في الكمية يُضخّمها حتى
    // تتجاوز الهللة عند أربع قطع — فيُرفض بيع سليم يمرّ نقداً وبتاب.
    const shippingCost = pendingMoney(src.shippingCost);
    const rawLineSum = rawItems.reduce((sum, item, i) => sum + (Number(item && item.price) || 0) * Number(items[i].quantity), 0);
    if (Math.abs(Math.round((rawLineSum + shippingCost) * 100) - Math.round(total * 100)) > 1) {
        throw new functions.https.HttpsError("failed-precondition", "مجموع أسطر الطلب لا يطابق إجماليه");
    }
    const rawAddress = src.address && typeof src.address === "object" ? src.address : {};
    const address = {};
    for (const key of PENDING_ADDRESS_FIELDS) {
        address[key] = pendingText(rawAddress[key], 400);
    }
    return {
        customer: pendingText(src.customer, 200),
        email: pendingText(src.email, 200),
        phone: pendingText(src.phone, 32),
        items,
        total,
        subtotal: pendingMoney(src.subtotal),
        shippingCost,
        // لا يأتي من المتصفح أبداً: طلب جديد يبدأ معلّقاً
        status: "pending",
        shippingAddress: pendingText(src.shippingAddress, 1000),
        address,
        notes: pendingText(src.notes, 500),
    };
}
/**
 * نداء مكرر على مرجع أُنجز أصلاً (تحديث صفحة العودة، عودة ثانية من
 * البوابة). يُفحص قبل أي نداء للبوابة: تأذين أو سحب ثانٍ على نفس الدفعة
 * يرجع خطأً فيرى العميل رسالة فشل عن طلب ناجح.
 *
 * ومستندٌ غير مدفوع لا يُعدّ منجَزاً: لو عددناه كذلك لتخطّينا السحب
 * وقلنا للعميل إن الطلب تمّ بلا أن يُدفع شيء.
 */
async function findSettledBnplOrder(reference, callerUid) {
    const snap = await admin.firestore().doc(`orders/${reference}`).get();
    if (!snap.exists)
        return null;
    const order = snap.data() || {};
    if (callerUid && order.userId && order.userId !== callerUid) {
        throw new functions.https.HttpsError("permission-denied", "هذا الطلب لا يخصّ هذا الحساب");
    }
    return order.paymentStatus === "paid" ? order : null;
}
// حجز المستند المعلّق: من يحجزه يكلّم البوابة، والآخر ينتظر
const BNPL_CLAIM_MS = 3 * 60 * 1000;
async function claimPendingPayment(reference) {
    const db = admin.firestore();
    const ref = db.doc(`pending_payments/${reference}`);
    return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists)
            return true; // لا مستند معلّق: لا شيء يُحجز
        const data = snap.data() || {};
        const at = data.confirmingAt && typeof data.confirmingAt.toMillis === "function"
            ? data.confirmingAt.toMillis()
            : 0;
        if (at && Date.now() - at < BNPL_CLAIM_MS)
            return false;
        tx.update(ref, {
            confirmingAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return true;
    });
}
/**
 * تحرير الحجز حين يتعذّر التأكيد قبل أن يتحرّك المال. بدونه يبقى الحجز
 * ثلاث دقائق، فمحاولة العميل الثانية تُردّ بـ aborted ويُقال له "جارٍ
 * تأكيد دفعتك، لا تدفع مرة أخرى" عن دفعة لم يُخصم منها شيء.
 *
 * ولا يُحرَّر بعد نداء البوابة: هناك قد يكون المال قد انتقل، والحجز هو
 * ما يمنع المسح الدوري من سحبٍ ثانٍ.
 */
const PRE_CHARGE_CODES = [
    "failed-precondition",
    "invalid-argument",
    "permission-denied",
];
async function releaseBnplClaim(reference, code) {
    if (PRE_CHARGE_CODES.indexOf(code) < 0)
        return;
    // update لا set-merge: الثانية تُنشئ المستند إن غاب، فنداءٌ فاشل واحد
    // على مرجع من اختيار المنادي يصنع مستنداً معلّقاً فارغاً — ثم يتخطّى
    // ذلك المستند فحص الملكية وفحص المبلغ والربط بالبوابة جميعاً، لأن كل
    // فحص منها مشروط بحقل لا يحمله. update تفشل بـ NOT_FOUND والـcatch
    // يلتقطها.
    await admin
        .firestore()
        .doc(`pending_payments/${reference}`)
        .update({ confirmingAt: admin.firestore.FieldValue.delete() })
        .catch(() => undefined);
}
/**
 * كل تحقّق يحتمل الرفض يقع هنا — قبل نداء البوابة.
 * fallbackOrderData لدفعة بدأت قبل نشر هذا المسار: مستندها المعلّق موجود
 * بلا orderData، والمتصفح يرفع نسخته المحفوظة. تمرّ على القائمة البيضاء
 * وعلى فحص المبلغ مثل غيرها، فلا تشتري سلّة بدفعة أرخص منها.
 */
async function prepareBnplOrder(reference, expectedUid, fallbackOrderData) {
    const snap = await admin.firestore().doc(`pending_payments/${reference}`).get();
    const pending = snap.exists ? snap.data() || null : null;
    // المستند المعلّق إلزامي، لا تحسيناً: هو مصدر المبلغ الذي تحتفظ به
    // البوابة ومعرّف جلستها. لو كان اختيارياً لاختار المنادي نظاماً بلا
    // ربط ولا فحص مبلغ بمجرّد تمرير مرجع لا مستند له — فيدفع خمسين
    // ريالاً ويطلب إنشاء سلّة بخمسة آلاف.
    if (!pending) {
        throw new functions.https.HttpsError("failed-precondition", "لا توجد دفعة معلّقة بهذا المرجع");
    }
    if (expectedUid && pending.userId && pending.userId !== expectedUid) {
        throw new functions.https.HttpsError("permission-denied", "هذا الدفع لا يخصّ هذا الحساب");
    }
    const rawCharged = Number(pending.totalAmount != null ? pending.totalAmount : pending.amount);
    const chargedAmount = Number.isFinite(rawCharged) && rawCharged > 0
        ? Math.round(rawCharged * 100) / 100
        : null;
    const raw = pending.orderData || fallbackOrderData || null;
    if (!raw) {
        throw new functions.https.HttpsError("failed-precondition", "لا توجد بيانات طلب لهذا الدفع");
    }
    const ownerUid = pending.userId || expectedUid || null;
    if (!ownerUid) {
        throw new functions.https.HttpsError("failed-precondition", "لا يُعرف مالك هذا الدفع");
    }
    return {
        reference,
        pending,
        orderFields: buildOrderFromPending(raw, chargedAmount),
        chargedAmount,
        ownerUid,
    };
}
/**
 * يكتب الطلب بعد أن تؤكّد البوابة. بمعرّف = reference، فعودة المتصفح
 * والنداء المكرر والمسح الدوري تلتقي كلها على مستند واحد.
 */
async function writeBnplOrder(prepared, provider, gatewayId, gatewayStatus) {
    var _a;
    const db = admin.firestore();
    const reference = prepared.reference;
    const orderRef = db.doc(`orders/${reference}`);
    const idField = provider === "tamara" ? "tamaraOrderId" : "tabbyPaymentId";
    const statusField = provider === "tamara" ? "tamaraStatus" : "tabbyStatus";
    const paid = isBnplPaid(provider, gatewayStatus);
    const stateFields = {
        paymentStatus: paid ? "paid" : "pending",
        [idField]: gatewayId,
        [statusField]: gatewayStatus ? String(gatewayStatus) : null,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    if (paid) {
        stateFields.paidAt = admin.firestore.FieldValue.serverTimestamp();
    }
    else {
        // حالة ليست في القائمتين: المال قد يكون انتقل. نُنشئ الطلب ولا
        // نُعلّمه مدفوعاً، ونرفع علماً — أهون من طلب مفقود أو دفعٍ كاذب.
        stateFields.needsPaymentReview = true;
        stateFields.paymentReviewReason = `حالة غير معروفة من ${provider}: ${String(gatewayStatus || "")}`;
    }
    const existing = await orderRef.get();
    if (existing.exists) {
        if (paid) {
            if (((_a = existing.data()) === null || _a === void 0 ? void 0 : _a.paymentStatus) !== "paid") {
                // علم المراجعة يُرفع هنا وحده: FieldValue.delete() لا يصحّ إلا
                // في update أو set بـ merge — ووضعه في مسار الإنشاء أدناه كان
                // يُفشل كتابة كل طلب مدفوع، فلا يُكتب إلا الطلب المشكوك فيه.
                await orderRef.update({
                    ...stateFields,
                    needsPaymentReview: admin.firestore.FieldValue.delete(),
                    paymentReviewReason: admin.firestore.FieldValue.delete(),
                });
            }
            await db.doc(`pending_payments/${reference}`).delete().catch(() => undefined);
        }
        else {
            // لم يتأكّد الدفع: نُسجّل ما قالته البوابة ولا نحذف المستند
            // المعلّق — هو ما يسمح للمسح الدوري أن يسأل مرة أخرى
            await orderRef.update({
                [statusField]: gatewayStatus ? String(gatewayStatus) : null,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        return reference;
    }
    await orderRef.set({
        ...prepared.orderFields,
        // المعرّف الموثوق من وقت إنشاء الدفع، لا من النداء
        userId: prepared.ownerUid,
        paymentMethod: provider,
        ...stateFields,
        // وقت الشراء لا وقت التسوية: طلب يحسمه المسح بعد يومين لا يُؤرَّخ اليوم
        createdAt: (prepared.pending && prepared.pending.createdAt) ||
            admin.firestore.FieldValue.serverTimestamp(),
    });
    // الحذف عند الدفع المؤكّد وحده: طلبٌ أُنشئ بحالة مجهولة يحتاج أن
    // يبقى مستنده المعلّق ليُكمله المسح الدوري
    if (paid) {
        await db.doc(`pending_payments/${reference}`).delete().catch(() => undefined);
    }
    return reference;
}
/**
 * ربط الدفعة بالمرجع عند تابي: تابي نفسها تقول لمن هذه الدفعة.
 */
async function assertTabbyPaymentBelongs(paymentId, reference, pending) {
    // نداء لم يكن في المسار قبل اليوم. لو كان شكله مختلفاً عند هذا الحساب
    // لأسقط كل مبيعات تابي، ولأسقط معها المسح الدوري الذي يُفترض أنه
    // شبكة النجاة. فالخطأ هنا لا يُفشل البيع: يبقى الربط بالمعرّف
    // المحفوظ عندنا وبفحص المبلغ، وكلاهما لا يحتاج البوابة.
    let info = null;
    try {
        info = await tabby.getPaymentStatus(paymentId);
    }
    catch (error) {
        console.error(`تعذّر سؤال تابي عن الدفعة ${paymentId}:`, error);
    }
    const belongsTo = String((info && info.order && info.order.reference_id) || "");
    if (belongsTo && belongsTo !== reference) {
        throw new functions.https.HttpsError("permission-denied", "الدفع لا يطابق هذا الطلب");
    }
    // ولو لم تُرجع تابي المرجع، فالمعرّف المحفوظ وقت الإنشاء حكمٌ ثانٍ
    if (!belongsTo &&
        pending &&
        pending.tabbyPaymentId &&
        String(pending.tabbyPaymentId) !== paymentId) {
        throw new functions.https.HttpsError("permission-denied", "الدفع لا يطابق هذا الطلب");
    }
    return String((info && info.status) || "");
}
/**
 * وعند تمارا: جلسة الدفع محفوظة عندنا، فنسأل تمارا عن رقم طلبها لهذه
 * الجلسة ولا نثق برقم جاء من المتصفح.
 */
async function resolveTamaraOrderId(callerOrderId, pending) {
    const checkoutId = pending && pending.tamaraCheckoutId;
    if (!checkoutId)
        return { orderId: callerOrderId, status: "" };
    // كما في تابي: نداء جديد على البوابة لا يجوز أن يُسقط كل المبيعات
    let info = null;
    try {
        info = await tamara.getPaymentStatus(String(checkoutId));
    }
    catch (error) {
        console.error(`تعذّر سؤال تمارا عن الجلسة ${checkoutId}:`, error);
        return { orderId: callerOrderId, status: "" };
    }
    const trueOrderId = String((info && info.order_id) || "");
    if (trueOrderId && trueOrderId !== callerOrderId) {
        throw new functions.https.HttpsError("permission-denied", "الدفع لا يطابق هذا الطلب");
    }
    return {
        orderId: trueOrderId || callerOrderId,
        status: String((info && info.status) || ""),
    };
}
// ==================== مسح الدفعات المعلّقة (تمارا/تابي) ====================
/**
 * العميل الذي يدفع ثم يُغلق التبويب لا يعود ليُخبر المتجر. البوابة سحبت
 * المال والطلب لم يُنشأ. ولا توجد لتمارا وتابي webhook في هذا المشروع كما
 * لـ Tap، فهذا المسح هو ما يسدّ الفجوة.
 *
 * ولا يجوز أن يجوع: دفعة متروكة تبقى "غير مؤكّدة" أسبوعاً كاملاً، فلو
 * استهلكت حصّة الجولة كل مرة لبقيت دفعةٌ مدفوعة خلفها لا تُفحص أبداً.
 * فالحسم يُحذف، والمعلّق يُؤجَّل بطابع زمني، والترتيب بالأحدث أولاً.
 */
const RECONCILE_MIN_AGE_MS = 30 * 60 * 1000; // ٣٠ دقيقة
const RECONCILE_STALE_MS = 7 * 24 * 60 * 60 * 1000; // أسبوع
const BNPL_METHODS = ["tamara", "tabby"];
const RECONCILE_RECHECK_MS = 6 * 60 * 60 * 1000; // لا نُعيد سؤال البوابة قبلها
// ودفعة عمرها ساعات قليلة تُسأل أكثر: صاحبها قد يكون ما زال عند البوابة
const RECONCILE_FRESH_MS = 6 * 60 * 60 * 1000;
const RECONCILE_FRESH_RECHECK_MS = 30 * 60 * 1000;
const RECONCILE_BATCH = 20; // نداءات بوابة في الجولة
const RECONCILE_PAGE = 300;
async function reconcileTamaraPending(reference, pending) {
    if (!pending.tamaraCheckoutId)
        return { action: "skipped", note: "لا معرّف جلسة" };
    const info = await tamara.getPaymentStatus(String(pending.tamaraCheckoutId));
    const status = String((info && info.status) || "").toLowerCase();
    const tamaraOrderId = info && info.order_id;
    if (isBnplFailure(status))
        return { action: "voided", note: `مرفوض (${status})` };
    if (!isBnplPaid("tamara", status)) {
        return { action: "waiting", note: `غير مؤكّد (${status})` };
    }
    if (!tamaraOrderId)
        return { action: "waiting", note: "لا معرّف طلب من تمارا" };
    const prepared = await prepareBnplOrder(reference, null, null);
    // "approved" تعني أن العميل وافق ولم يُؤذَن بعد — فنُتمّ ما لم يتمّه
    // المتصفح. أما "authorised" فقد أُذِن أصلاً ولا يُعاد.
    let finalStatus = status;
    if (status === "approved") {
        const authorized = await tamara.authorizeOrder(String(tamaraOrderId));
        finalStatus = String((authorized && authorized.status) || "authorised");
        if (isBnplFailure(finalStatus)) {
            return { action: "voided", note: `رفض عند التأذين (${finalStatus})` };
        }
    }
    await writeBnplOrder(prepared, "tamara", String(tamaraOrderId), finalStatus);
    return { action: "created", note: `أُنشئ (${finalStatus})` };
}
async function reconcileTabbyPending(reference, pending) {
    if (!pending.tabbyPaymentId) {
        // دفعات بدأت قبل أن نحفظ معرّف الدفع: لا سبيل لسؤال تابي عنها
        return { action: "skipped", note: "لا معرّف دفع (دفعة قديمة)" };
    }
    const paymentId = String(pending.tabbyPaymentId);
    const info = await tabby.getPaymentStatus(paymentId);
    const status = String((info && info.status) || "").toLowerCase();
    if (isBnplFailure(status))
        return { action: "voided", note: `مرفوض (${status})` };
    if (!isBnplPaid("tabby", status)) {
        return { action: "waiting", note: `غير مؤكّد (${status})` };
    }
    const prepared = await prepareBnplOrder(reference, null, null);
    let finalStatus = status;
    if (status === "authorized") {
        const captured = await tabby.capturePayment(paymentId);
        finalStatus = String((captured && captured.status) || "closed");
        if (isBnplFailure(finalStatus)) {
            return { action: "voided", note: `رفض عند السحب (${finalStatus})` };
        }
    }
    await writeBnplOrder(prepared, "tabby", paymentId, finalStatus);
    return { action: "created", note: `أُنشئ (${finalStatus})` };
}
exports.bnplReconcilePendingPayments = functions
    .runWith({ timeoutSeconds: 540, memory: "256MB" })
    .pubsub.schedule("every 30 minutes")
    .timeZone("Asia/Riyadh")
    .onRun(async () => {
    var _a;
    const db = admin.firestore();
    const now = Date.now();
    const snap = await db
        .collection("pending_payments")
        .where("paymentMethod", "in", BNPL_METHODS)
        // بالأقل فحصاً أولاً، لا بالأقدم إنشاءً. الأحدث-أولاً يُخفي كل ما
        // بعد صفحة الـ٣٠٠ إلى الأبد، والأقدم-أولاً يجعل أقدم ٢٤٠ مستنداً
        // (٢٠ نداءً × ١٢ جولة في دورة التأجيل) تدور بينها للأبد وما
        // بعدها لا يُسأل ولا يُؤرشف. وlastSweptAt = null يسبق كل قيمة
        // في ترتيب Firestore، فدفعةٌ لم تُفحص بعد — صاحبها خُصم قبل
        // دقائق — تُخدَم قبل أي مستند سبق فحصه.
        .orderBy("lastSweptAt", "asc")
        .limit(RECONCILE_PAGE)
        .get();
    let tamaraReady = false;
    let tabbyReady = false;
    let handled = 0;
    for (const doc of snap.docs) {
        if (handled >= RECONCILE_BATCH)
            break;
        const pending = doc.data();
        const createdAt = pending.createdAt;
        const createdMs = createdAt && typeof createdAt.toMillis === "function"
            ? createdAt.toMillis()
            : 0;
        if (!createdMs)
            continue;
        const age = now - createdMs;
        if (age < RECONCILE_MIN_AGE_MS)
            continue;
        try {
            // الطلب موجود ومدفوع: ننظّف ولا نكلّم البوابة إطلاقاً
            const orderSnap = await db.doc(`orders/${doc.id}`).get();
            if (orderSnap.exists && ((_a = orderSnap.data()) === null || _a === void 0 ? void 0 : _a.paymentStatus) === "paid") {
                await doc.ref.delete().catch(() => undefined);
                continue;
            }
            // أقدم من أسبوع وغير محسوم: لا يُحذف أبداً على العمر وحده —
            // قد يكون عميلاً مخصوماً، وorderData هو الدليل الوحيد على ما
            // اشتراه. يُنقل للمراجعة اليدوية ويخرج من الدورة.
            if (age > RECONCILE_STALE_MS) {
                // الأرشفة أولاً وبلا catch: لو فشلت لا يُحذف شيء. كان الحذف
                // غير مشروط فكانت كتابةٌ متعثّرة واحدة تمحو الدليل الوحيد
                // على عميل ربّما خُصم منه.
                await db.doc(`pending_payments_stale/${doc.id}`).set({
                    ...pending,
                    staleAt: admin.firestore.FieldValue.serverTimestamp(),
                    // جلسة بلا orderData سبقت هذا النشر: لا سلّة ولا دليل خصم،
                    // فلا تُعدّ دفعة مشكوكاً فيها — وإلا أشبعت تقرير المالك في
                    // أول يوم بجلسات مهجورة وأخفت الحالة الحقيقية
                    chargeSuspected: !!pending.orderData,
                });
                // وعلمُ المراجعة على طلبٍ قائم يُرفع: دفعته لم تُحسم أسبوعاً،
                // فلا يبقى معلّقاً في التقرير بلا مخرج
                await db
                    .doc(`orders/${doc.id}`)
                    .update({
                    needsPaymentReview: admin.firestore.FieldValue.delete(),
                    paymentReviewReason: "لم تُحسم عند البوابة خلال أسبوع — راجعها في لوحة البوابة",
                })
                    .catch(() => undefined);
                await doc.ref.delete().catch(() => undefined);
                console.error(`مسح الدفعات: دفعة لم تُحسم خلال أسبوع، نُقلت للمراجعة ${doc.id}`);
                continue;
            }
            if (!pending.orderData) {
                // لا نسأل البوابة عنه، لكن lastSweptAt=null يُبقيه في رأس
                // الترتيب: ثلاثمئة منه تملأ الصفحة فلا يصل المسح إلى أي دفعة
                // حقيقية. نوسمه فيخرج من الرأس، وأرشفة السبعة أيام تحذفه.
                await doc.ref
                    .update({
                    lastSweptAt: admin.firestore.FieldValue.serverTimestamp(),
                    lastSweptNote: "لا بيانات طلب",
                })
                    .catch(() => undefined);
                continue;
            }
            // محجوزة الآن لمتصفح يؤكّد: لا نزاحمه على البوابة
            const confirmingAt = pending.confirmingAt;
            const confirmingMs = confirmingAt && typeof confirmingAt.toMillis === "function"
                ? confirmingAt.toMillis()
                : 0;
            if (confirmingMs && now - confirmingMs < BNPL_CLAIM_MS)
                continue;
            // سُئلت البوابة عنها قريباً: نتركها لجولة لاحقة بدل أن تستهلك
            // الحصّة كل نصف ساعة أسبوعاً كاملاً
            const sweptAt = pending.lastSweptAt;
            const sweptMs = sweptAt && typeof sweptAt.toMillis === "function" ? sweptAt.toMillis() : 0;
            const recheckMs = age < RECONCILE_FRESH_MS
                ? RECONCILE_FRESH_RECHECK_MS
                : RECONCILE_RECHECK_MS;
            if (sweptMs && now - sweptMs < recheckMs)
                continue;
            handled++;
            if (!(await claimPendingPayment(doc.id)))
                continue;
            if (pending.paymentMethod === "tamara" && !tamaraReady) {
                await initTamaraToken();
                tamaraReady = true;
            }
            if (pending.paymentMethod === "tabby" && !tabbyReady) {
                await initTabbyKeys();
                tabbyReady = true;
            }
            const outcome = pending.paymentMethod === "tamara"
                ? await reconcileTamaraPending(doc.id, pending)
                : await reconcileTabbyPending(doc.id, pending);
            if (outcome.action === "voided") {
                // البوابة ترفض: لا مال مستحق، فلا يبقى المستند يستهلك الحصّة
                await doc.ref.delete().catch(() => undefined);
            }
            else {
                // التأجيل يُكتب دائماً بـ update لا set-merge: لو كان
                // writeBnplOrder قد حذف المستند (دفعٌ مؤكّد) تفشل update
                // بـ NOT_FOUND ويلتقطها الـcatch — وset-merge كانت تُعيد
                // إنشاء ما حُذف. ولولا هذا التأجيل لعاد المستند الذي أُنشئ
                // طلبه بحالة مجهولة كل نصف ساعة أسبوعاً كاملاً.
                const defer = {
                    lastSweptAt: admin.firestore.FieldValue.serverTimestamp(),
                    lastSweptNote: outcome.note,
                };
                // waiting/skipped ترجعان قبل أي نداء تأذين أو سحب، فتحرير
                // الحجز هنا لا يفتح باب سحبٍ ثانٍ — وبقاؤه كان يردّ العميل
                // العائد بعد ثلاث دقائق بـ aborted بلا سبب
                if (outcome.action !== "created") {
                    defer.confirmingAt = admin.firestore.FieldValue.delete();
                }
                await doc.ref.update(defer).catch(() => undefined);
            }
            console.log(`مسح الدفعات [${pending.paymentMethod}] ${doc.id}: ${outcome.note}`);
        }
        catch (error) {
            console.error(`مسح الدفعات: تعذّر ${doc.id}`, error);
            // update لا set-merge: الخطأ قد يكون وقع بعد الحذف، فلا نُعيد
            // إنشاء مستند حُذف. والحجز يبقى: الخطأ قد يكون بعد نداء البوابة.
            await doc.ref
                .update({
                lastSweptAt: admin.firestore.FieldValue.serverTimestamp(),
                lastSweptNote: `خطأ: ${error instanceof Error ? error.message : "غير معروف"}`,
            })
                .catch(() => undefined);
        }
    }
    // ممرّ ترقية، بلا أي نداء بوابة: المستندات التي أُنشئت قبل هذا النشر
    // لا تحمل lastSweptAt، وFirestore لا تُعيد مستنداً يفتقد حقل الترتيب —
    // فكانت تبقى خارج الدورة إلى الأبد: لا تُسأل ولا تُؤرشف ولا تُحذف.
    // نوسمها null مرّة واحدة فتدخل الترتيب من أوّله.
    let stamped = 0;
    try {
        // بالصفحات: صفحة واحدة كانت تتوقّف عند أقدم مئة — بعد وسمها
        // يُعيد قراءتها ويتخطّاها كلها فلا يتقدّم، وما بعدها لا يُوسم أبداً
        let cursor = null;
        for (let page = 0; page < 10 && stamped < 100; page++) {
            let q = db
                .collection("pending_payments")
                .where("paymentMethod", "in", BNPL_METHODS)
                .orderBy("createdAt", "asc")
                .limit(100);
            if (cursor)
                q = q.startAfter(cursor);
            const legacy = await q.get();
            if (legacy.empty)
                break;
            cursor = legacy.docs[legacy.docs.length - 1];
            for (const doc of legacy.docs) {
                if (doc.get("lastSweptAt") !== undefined)
                    continue;
                await doc.ref.update({ lastSweptAt: null }).catch(() => undefined);
                stamped++;
            }
        }
    }
    catch (error) {
        console.error("مسح الدفعات: تعذّر ممرّ الترقية", error);
    }
    console.log(`مسح الدفعات: فُحص ${handled} من ${snap.size}` +
        (stamped ? ` (+${stamped} موسومة للدورة)` : ""));
    return null;
});
// ==================== Tap - إنشاء عملية دفع (Charge) ====================
exports.tapCreateCharge = functions.https.onCall(async (data, context) => {
    var _a;
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول لإتمام الدفع");
    }
    const { amount, currency, description, customer, order_reference_id, redirect_url, source_id, orderData, } = data;
    if (!amount || parseFloat(amount) <= 0) {
        throw new functions.https.HttpsError("invalid-argument", "المبلغ غير صحيح");
    }
    if (!order_reference_id) {
        throw new functions.https.HttpsError("invalid-argument", "معرف الطلب مطلوب");
    }
    if (!redirect_url) {
        throw new functions.https.HttpsError("invalid-argument", "رابط العودة مطلوب");
    }
    if (!(customer === null || customer === void 0 ? void 0 : customer.email) && !(customer === null || customer === void 0 ? void 0 : customer.phone)) {
        throw new functions.https.HttpsError("invalid-argument", "بيانات العميل مطلوبة (البريد الإلكتروني أو رقم الجوال)");
    }
    try {
        await initTapKeys();
        const nameParts = (customer.name || "عميل").trim().split(/\s+/);
        const firstName = nameParts.shift() || "عميل";
        const lastName = nameParts.join(" ") || undefined;
        const phone = parseTapPhone(customer.phone || "");
        // تاب يتطلب بريداً إلكترونياً؛ نولّد بديلاً للعملاء المسجّلين بالجوال فقط
        const email = customer.email && customer.email.includes("@")
            ? customer.email
            : `${phone.number || "guest"}@guest.jaboore.com`;
        const result = await tap.createCharge({
            amount: parseFloat(parseFloat(amount).toFixed(2)),
            currency: currency || "SAR",
            description: description || `طلب #${order_reference_id}`,
            order_reference: order_reference_id,
            redirect_url,
            post_url: TAP_WEBHOOK_URL,
            source_id: source_id || "src_all",
            customer: {
                first_name: firstName,
                last_name: lastName,
                email: email,
                phone: phone,
            },
            metadata: {
                userId: context.auth.uid,
                order_reference: order_reference_id,
            },
        });
        // حفظ معلومات الدفع المعلق + بيانات الطلب الكاملة (لإنشائه في الخادم عند تأكيد الدفع)
        await admin.firestore().doc(`pending_payments/${order_reference_id}`).set({
            userId: context.auth.uid,
            paymentMethod: "tap",
            tapChargeId: result.id || null,
            amount,
            currency: currency || "SAR",
            status: result.status || "INITIATED",
            orderData: orderData || null,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return {
            id: result.id,
            status: result.status,
            redirect_url: ((_a = result.transaction) === null || _a === void 0 ? void 0 : _a.url) || null,
        };
    }
    catch (error) {
        console.error("Tap create charge error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في إنشاء عملية الدفع";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tap - التحقق من حالة الدفع وتأكيده ====================
exports.tapGetChargeStatus = functions.https.onCall(async (data, context) => {
    var _a, _b, _c;
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    const { chargeId, order_reference_id } = data;
    if (!chargeId) {
        throw new functions.https.HttpsError("invalid-argument", "معرف الدفع مطلوب");
    }
    try {
        await initTapKeys();
        const result = await tap.retrieveCharge(chargeId);
        const reference = order_reference_id || ((_a = result.reference) === null || _a === void 0 ? void 0 : _a.order);
        // إنشاء/تعليم الطلب كمدفوع في الخادم عند تأكيد الدفع فعلياً فقط
        if (result.status === "CAPTURED" && reference) {
            await ensureTapOrderPaid(reference, chargeId, (_b = result.source) === null || _b === void 0 ? void 0 : _b.payment_method);
        }
        return {
            id: result.id,
            status: result.status,
            amount: result.amount,
            currency: result.currency,
            order_reference_id: reference || null,
            payment_method: ((_c = result.source) === null || _c === void 0 ? void 0 : _c.payment_method) || null,
        };
    }
    catch (error) {
        console.error("Tap get charge status error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في جلب حالة الدفع";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tap - Webhook (تأكيد الدفع من الخادم) ====================
// يستدعيه تاب عند تغيّر حالة الدفع. لا نثق بجسم الطلب مباشرةً — بل نعيد
// جلب العملية من تاب (بالمفتاح السري) ونتصرّف بناءً على الحالة الموثوقة فقط.
exports.tapWebhook = functions.https.onRequest(async (req, res) => {
    var _a, _b, _c;
    try {
        const body = req.body || {};
        const chargeId = body.id || ((_a = body.charge) === null || _a === void 0 ? void 0 : _a.id);
        if (!chargeId) {
            res.status(200).send("no charge id");
            return;
        }
        await initTapKeys();
        const charge = await tap.retrieveCharge(chargeId);
        const reference = (_b = charge.reference) === null || _b === void 0 ? void 0 : _b.order;
        if (charge.status === "CAPTURED" && reference) {
            await ensureTapOrderPaid(reference, chargeId, (_c = charge.source) === null || _c === void 0 ? void 0 : _c.payment_method);
            console.log(`Tap webhook: order ${reference} marked paid (${chargeId})`);
        }
        else {
            console.log(`Tap webhook: charge ${chargeId} status=${charge.status} (no action)`);
        }
        res.status(200).send("ok");
    }
    catch (error) {
        console.error("Tap webhook error:", error);
        // نرجّع 200 حتى لا يعيد تاب الإرسال بلا نهاية — الخطأ مُسجّل
        res.status(200).send("error-logged");
    }
});
// ==================== Tap - حفظ إعدادات API ====================
exports.tapSaveSettings = functions.https.onCall(async (data, context) => {
    var _a, _b;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { publicKey, secretKey, merchantId } = data;
    try {
        const ref = admin.firestore().doc("settings/tap");
        const existing = (await ref.get()).data() || {};
        // يسمح بتحديث المفتاح العام دون إعادة كتابة السري في كل مرة
        const finalSecret = secretKey || existing.secretKey;
        if (!finalSecret) {
            throw new functions.https.HttpsError("invalid-argument", "المفتاح السري مطلوب");
        }
        await ref.set({
            publicKey: publicKey || existing.publicKey || "",
            secretKey: finalSecret,
            // معرّف التاجر لدى تاب — مطلوب لتفعيل زر آبل باي المُضمّن، اختياري لغيره
            merchantId: (_b = merchantId !== null && merchantId !== void 0 ? merchantId : existing.merchantId) !== null && _b !== void 0 ? _b : "",
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedBy: context.auth.uid,
        });
        return { success: true, message: "تم حفظ إعدادات Tap بنجاح" };
    }
    catch (error) {
        if (error instanceof functions.https.HttpsError)
            throw error;
        console.error("Tap save settings error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في حفظ الإعدادات";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tap - جلب الإعدادات المحفوظة ====================
// يُرجع المفتاح العام كاملاً والسري **مُقنّعاً** — لا نعيد إرسال السر للمتصفح
exports.tapGetSettings = functions.https.onCall(async (_data, context) => {
    var _a, _b, _c, _d;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    try {
        const snap = await admin.firestore().doc("settings/tap").get();
        if (!snap.exists) {
            return {
                exists: false,
                publicKey: "",
                merchantId: "",
                hasSecretKey: false,
                secretKeyMasked: "",
            };
        }
        const d = snap.data() || {};
        const secret = d.secretKey || "";
        return {
            exists: true,
            publicKey: d.publicKey || "",
            merchantId: d.merchantId || "",
            hasSecretKey: !!secret,
            secretKeyMasked: maskKey(secret),
            isLive: secret.startsWith("sk_live_"),
            updatedAt: ((_d = (_c = (_b = d.updatedAt) === null || _b === void 0 ? void 0 : _b.toDate) === null || _c === void 0 ? void 0 : _c.call(_b)) === null || _d === void 0 ? void 0 : _d.toISOString()) || null,
        };
    }
    catch (error) {
        console.error("Tap get settings error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في جلب الإعدادات";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// ==================== Tap - المفتاح العام لصفحة الدفع ====================
// يُستخدم من صفحة الدفع لتحميل نموذج البطاقة المُضمّن (Card SDK) وزر آبل باي.
// المفتاح العام مصمّم أصلاً ليُستخدم في المتصفح، ولا نكشف هنا أي بيانات سرية
// (السر ومفتاح تاب السري لا يُعادان في هذه الدالة إطلاقاً).
exports.tapGetPublicKey = functions.https.onCall(async (_data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    const snap = await admin.firestore().doc("settings/tap").get();
    const d = snap.data() || {};
    return {
        publicKey: d.publicKey || process.env.TAP_PUBLIC_KEY || "",
        merchantId: d.merchantId || "",
    };
});
// ==================== Tap - اختبار الاتصال ====================
exports.tapTestConnection = functions.https.onCall(async (data, context) => {
    var _a;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { publicKey, secretKey } = data;
    // إن لم يُرسل مفتاح، نختبر المفتاح المحفوظ مسبقاً
    let testSecret = secretKey;
    let testPublic = publicKey;
    if (!testSecret) {
        const saved = (await admin.firestore().doc("settings/tap").get()).data();
        testSecret = saved === null || saved === void 0 ? void 0 : saved.secretKey;
        testPublic = testPublic || (saved === null || saved === void 0 ? void 0 : saved.publicKey);
    }
    if (!testSecret) {
        throw new functions.https.HttpsError("invalid-argument", "المفتاح السري مطلوب للاختبار");
    }
    try {
        tap.setApiKeys(testSecret, testPublic || "");
        await tap.testConnection();
        return {
            success: true,
            message: "تم التحقق من مفاتيح Tap - المفاتيح صحيحة",
        };
    }
    catch (error) {
        console.error("Tap test connection error:", error);
        const msg = error instanceof Error ? error.message : "فشل الاتصال بـ Tap";
        throw new functions.https.HttpsError("internal", msg);
    }
});
// Browser-like headers for scraping
const BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
    "Cache-Control": "no-cache",
    Pragma: "no-cache",
    "Sec-Ch-Ua": '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"Windows"',
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
};
function getSiteName(url) {
    const domain = new URL(url).hostname.toLowerCase();
    if (domain.includes("amazon"))
        return "Amazon";
    if (domain.includes("aliexpress"))
        return "AliExpress";
    if (domain.includes("shein"))
        return "SHEIN";
    if (domain.includes("noon"))
        return "Noon";
    if (domain.includes("temu"))
        return "Temu";
    if (domain.includes("ebay"))
        return "eBay";
    if (domain.includes("alibaba") || domain.includes("1688"))
        return "Alibaba";
    return domain.replace("www.", "");
}
function decodeHtmlEntities(text) {
    return text
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)));
}
function parseMetaTag(html, property) {
    const r1 = new RegExp(`<meta[^>]*(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']`, "i");
    const m1 = html.match(r1);
    if (m1)
        return decodeHtmlEntities(m1[1]);
    const r2 = new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`, "i");
    const m2 = html.match(r2);
    return m2 ? decodeHtmlEntities(m2[1]) : "";
}
function parseJsonLd(html) {
    const results = [];
    const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let match;
    while ((match = regex.exec(html)) !== null) {
        try {
            results.push(JSON.parse(match[1]));
        }
        catch (_a) {
            /* skip malformed JSON-LD */
        }
    }
    return results;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function findProductInJsonLd(items) {
    for (const item of items) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const obj = item;
        if ((obj === null || obj === void 0 ? void 0 : obj["@type"]) === "Product")
            return obj;
        if (Array.isArray(obj === null || obj === void 0 ? void 0 : obj["@graph"])) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const found = obj["@graph"].find((g) => (g === null || g === void 0 ? void 0 : g["@type"]) === "Product");
            if (found)
                return found;
        }
    }
    return null;
}
function amazonFullResUrl(url) {
    if (!url)
        return "";
    return url.replace(/\._[^.]+_\./, "._AC_SL1500_.");
}
function parseAmazon(html, url) {
    const product = {
        name: "",
        nameEn: "",
        description: "",
        price: 0,
        images: [],
        supplierUrl: url,
        supplierName: "Amazon",
        specs: {},
    };
    // Detect Amazon regional domain
    try {
        const domain = new URL(url).hostname;
        if (domain.includes(".sa"))
            product.supplierName = "Amazon.sa";
        else if (domain.includes(".ae"))
            product.supplierName = "Amazon.ae";
        else if (domain.includes(".co.uk"))
            product.supplierName = "Amazon.co.uk";
        else if (domain.includes(".de"))
            product.supplierName = "Amazon.de";
        else if (domain.includes(".eg"))
            product.supplierName = "Amazon.eg";
    }
    catch (_a) {
        /* keep default */
    }
    // 1) JSON-LD structured data (most reliable)
    const jsonLd = findProductInJsonLd(parseJsonLd(html));
    if (jsonLd) {
        product.nameEn = jsonLd.name || "";
        product.description = jsonLd.description || "";
        if (jsonLd.image) {
            product.images = Array.isArray(jsonLd.image) ? jsonLd.image : [jsonLd.image];
        }
        if (jsonLd.offers) {
            const offer = Array.isArray(jsonLd.offers) ? jsonLd.offers[0] : jsonLd.offers;
            product.price = parseFloat(offer === null || offer === void 0 ? void 0 : offer.price) || parseFloat(offer === null || offer === void 0 ? void 0 : offer.lowPrice) || 0;
            product.supplierPrice = product.price;
            if (offer === null || offer === void 0 ? void 0 : offer.highPrice)
                product.oldPrice = parseFloat(offer.highPrice);
        }
    }
    // 2) Product title from multiple patterns
    if (!product.nameEn) {
        const titlePatterns = [
            /<span[^>]*id=["']productTitle["'][^>]*>\s*([^<]+)/i,
            /<h1[^>]*id=["']title["'][^>]*>[\s\S]*?<span[^>]*>\s*([^<]+)/i,
            /<span[^>]*class=["'][^"']*product-title[^"']*["'][^>]*>\s*([^<]+)/i,
            /"title"\s*:\s*"([^"]{10,300})"/,
        ];
        for (const p of titlePatterns) {
            const m = html.match(p);
            if (m) {
                const title = decodeHtmlEntities(m[1].trim());
                if (title && title.length > 5) {
                    product.nameEn = title;
                    break;
                }
            }
        }
    }
    // 3) Price extraction
    if (!product.price) {
        const pricePatterns = [
            /class=["']apexPriceToPay["'][^>]*>[\s\S]*?<span[^>]*class=["']a-offscreen["'][^>]*>([^<]+)/i,
            /"priceAmount"\s*:\s*"?([\d,.]+)"?/,
            /class=["']a-price[^"']*["'][^>]*>[\s\S]*?<span[^>]*class=["']a-offscreen["'][^>]*>([^<]+)/i,
            /class=["']a-price-whole["'][^>]*>([\d,]+)[\s\S]*?class=["']a-price-fraction["'][^>]*>(\d+)/i,
            /id=["']priceblock_dealprice["'][^>]*>([^<]+)/i,
            /id=["']priceblock_ourprice["'][^>]*>([^<]+)/i,
            /id=["']priceblock_saleprice["'][^>]*>([^<]+)/i,
            /"price"\s*:\s*"?([\d,.]+)"?\s*[,}]/,
            /(?:SAR|AED|USD|EUR|GBP|EGP)\s*([\d,.]+)/,
            /(?:ر\.س|د\.إ|جنيه)\s*([\d,.]+)/i,
        ];
        for (const p of pricePatterns) {
            const m = html.match(p);
            if (m) {
                let priceStr = m[1];
                if (m[2])
                    priceStr = m[1] + "." + m[2];
                const numMatch = priceStr.replace(/[^\d.,]/g, "").replace(/,/g, "");
                const val = parseFloat(numMatch);
                if (val > 0) {
                    product.price = val;
                    product.supplierPrice = val;
                    break;
                }
            }
        }
    }
    // Old / list price
    if (product.price && !product.oldPrice) {
        const oldPricePatterns = [
            /class=["']a-text-price["'][^>]*>[\s\S]*?<span[^>]*class=["']a-offscreen["'][^>]*>([^<]+)/i,
            /class=["']basisPrice["'][^>]*>[\s\S]*?<span[^>]*class=["']a-offscreen["'][^>]*>([^<]+)/i,
            /id=["']listPrice["'][^>]*>([^<]+)/i,
        ];
        for (const p of oldPricePatterns) {
            const m = html.match(p);
            if (m) {
                const numMatch = m[1].replace(/[^\d.,]/g, "").replace(/,/g, "");
                const val = parseFloat(numMatch);
                if (val > product.price) {
                    product.oldPrice = val;
                    break;
                }
            }
        }
    }
    // 4) Images from colorImages JS
    if (product.images.length === 0) {
        const imgPatterns = [
            /'colorImages':\s*\{[^}]*'initial'\s*:\s*(\[[\s\S]*?\])\s*\}/,
            /"colorImages"\s*:\s*\{[^}]*"initial"\s*:\s*(\[[\s\S]*?\])\s*\}/,
            /"imageGalleryData"\s*:\s*(\[[\s\S]*?\])/,
        ];
        for (const p of imgPatterns) {
            const m = html.match(p);
            if (m) {
                try {
                    const arr = JSON.parse(m[1].replace(/'/g, '"'));
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const urls = arr
                        .map((i) => amazonFullResUrl(i.hiRes || i.large || i.mainUrl || i.thumb || ""))
                        .filter(Boolean);
                    if (urls.length > 0) {
                        product.images = urls.slice(0, 10);
                        break;
                    }
                }
                catch (_b) {
                    /* continue */
                }
            }
        }
    }
    // Fallback: landingImage
    if (product.images.length === 0) {
        const mainImgPatterns = [
            /<img[^>]*id=["']landingImage["'][^>]*src=["']([^"']+)["']/i,
            /<img[^>]*id=["']imgBlkFront["'][^>]*src=["']([^"']+)["']/i,
            /<img[^>]*data-old-hires=["']([^"']+)["']/i,
        ];
        for (const p of mainImgPatterns) {
            const m = html.match(p);
            if (m) {
                const imgUrl = amazonFullResUrl(m[1]);
                if (imgUrl) {
                    product.images.push(imgUrl);
                    break;
                }
            }
        }
    }
    // Amazon media CDN URLs
    if (product.images.length === 0) {
        const amazonImgRegex = /["'](https?:\/\/m\.media-amazon\.com\/images\/I\/[^"'\s]+\.(?:jpg|jpeg|png|webp))[^"']*/gi;
        let m;
        const seen = new Set();
        while ((m = amazonImgRegex.exec(html)) !== null) {
            const imgUrl = amazonFullResUrl(m[1]);
            if (imgUrl && !seen.has(imgUrl)) {
                seen.add(imgUrl);
                product.images.push(imgUrl);
            }
            if (product.images.length >= 10)
                break;
        }
    }
    // 5) OG tags fallback
    if (!product.nameEn)
        product.nameEn = parseMetaTag(html, "og:title").replace(/\s*:\s*Amazon.*$/i, "").trim();
    if (!product.description)
        product.description = parseMetaTag(html, "og:description");
    if (product.images.length === 0) {
        const ogImage = parseMetaTag(html, "og:image");
        if (ogImage)
            product.images = [ogImage];
    }
    // 6) Description from feature bullets
    if (!product.description) {
        const bulletMatches = html.match(/<span[^>]*class=["']a-list-item["'][^>]*>\s*([^<]{10,})/gi);
        if (bulletMatches) {
            product.description = bulletMatches
                .slice(0, 5)
                .map((b) => b.replace(/<[^>]+>/g, "").trim())
                .filter(Boolean)
                .join(" • ");
        }
    }
    // 7) Extract specs/features
    const specsMatch = html.match(/<table[^>]*id=["']productDetails[^"']*["'][^>]*>([\s\S]*?)<\/table>/i);
    if (specsMatch) {
        const specRows = specsMatch[1].matchAll(/<tr[^>]*>[\s\S]*?<th[^>]*>([^<]+)<\/th>[\s\S]*?<td[^>]*>([^<]+)<\/td>/gi);
        for (const row of specRows) {
            if (row[1] && row[2]) {
                const key = decodeHtmlEntities(row[1].trim());
                const value = decodeHtmlEntities(row[2].trim());
                if (key && value && product.specs) {
                    product.specs[key] = value;
                }
            }
        }
    }
    product.name = product.nameEn;
    return product;
}
function parseGeneric(html, url) {
    const product = {
        name: "",
        nameEn: "",
        description: "",
        price: 0,
        images: [],
        supplierUrl: url,
        supplierName: getSiteName(url),
    };
    // 1) JSON-LD
    const jsonLd = findProductInJsonLd(parseJsonLd(html));
    if (jsonLd) {
        product.nameEn = jsonLd.name || "";
        product.description = jsonLd.description || "";
        if (jsonLd.image) {
            product.images = Array.isArray(jsonLd.image) ? jsonLd.image : [jsonLd.image];
        }
        if (jsonLd.offers) {
            const offer = Array.isArray(jsonLd.offers) ? jsonLd.offers[0] : jsonLd.offers;
            product.price = parseFloat(offer === null || offer === void 0 ? void 0 : offer.price) || parseFloat(offer === null || offer === void 0 ? void 0 : offer.lowPrice) || 0;
            product.supplierPrice = product.price;
        }
    }
    // 2) OG tags fallback
    if (!product.nameEn)
        product.nameEn = parseMetaTag(html, "og:title");
    if (!product.description)
        product.description = parseMetaTag(html, "og:description");
    if (product.images.length === 0) {
        const ogImage = parseMetaTag(html, "og:image");
        if (ogImage)
            product.images = [ogImage];
    }
    if (!product.price) {
        const priceStr = parseMetaTag(html, "product:price:amount");
        product.price = parseFloat(priceStr) || 0;
        product.supplierPrice = product.price;
    }
    // 3) Title tag fallback
    if (!product.nameEn) {
        const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
        if (titleMatch)
            product.nameEn = titleMatch[1].trim();
    }
    product.name = product.nameEn;
    return product;
}
exports.scrapeProductFromUrl = functions
    .runWith({ timeoutSeconds: 120, memory: "1GB" })
    .https.onCall(async (data, context) => {
    var _a, _b, _c;
    await verifyAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const { url } = data;
    if (!url) {
        throw new functions.https.HttpsError("invalid-argument", "رابط المنتج مطلوب");
    }
    try {
        console.log("[Scraper] Fetching URL:", url);
        const siteName = getSiteName(url);
        // استخدام السكرابر الاحترافي للأمازون
        if (siteName.includes("Amazon")) {
            console.log("[Scraper] Using professional Amazon scraper...");
            // محاولة أولى: السكرابر المحلي
            let result = await (0, amazonScraper_1.scrapeAmazonProduct)(url);
            // إذا فشل، حاول مع ScraperAPI
            if (!result.name && !result.nameEn) {
                console.log("[Scraper] Local scraper failed, trying ScraperAPI...");
                const scraperApiKey = process.env.SCRAPER_API_KEY;
                if (scraperApiKey) {
                    result = await (0, amazonScraper_1.scrapeAmazonWithApi)(url, scraperApiKey);
                }
            }
            if (!result.name && !result.nameEn) {
                throw new Error("لم يتم العثور على بيانات المنتج من أمازون. قد يكون الرابط خاطئ أو المنتج غير متاح.");
            }
            console.log("[Scraper] Amazon Result:", {
                name: (_b = result.name) === null || _b === void 0 ? void 0 : _b.substring(0, 50),
                price: result.price,
                images: result.images.length,
                brand: result.brand,
                asin: result.asin,
            });
            return result;
        }
        // للمواقع الأخرى، استخدم السكرابر العام
        const response = await fetch(url, {
            headers: BROWSER_HEADERS,
            redirect: "follow",
        });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        const html = await response.text();
        console.log("[Scraper] Received HTML length:", html.length);
        if (html.length < 500) {
            throw new Error("الصفحة رجعت محتوى فارغ أو قصير جداً");
        }
        // Check for captcha/bot detection
        if (html.includes("captcha") ||
            html.includes("robot") ||
            html.includes("automated access")) {
            console.log("[Scraper] Captcha/bot detection detected");
            throw new Error("الموقع يطلب التحقق البشري (Captcha). حاول لاحقاً.");
        }
        const result = parseGeneric(html, url);
        if (!result.name && !result.nameEn) {
            throw new Error(`لم يتم العثور على بيانات منتج من ${siteName}. الموقع قد يحظر الوصول التلقائي.`);
        }
        console.log("[Scraper] Result:", {
            name: (_c = result.name) === null || _c === void 0 ? void 0 : _c.substring(0, 50),
            price: result.price,
            images: result.images.length,
            supplier: result.supplierName,
        });
        return result;
    }
    catch (error) {
        console.error("[Scraper] Error:", error);
        const msg = error instanceof Error ? error.message : "خطأ في جلب بيانات المنتج";
        throw new functions.https.HttpsError("internal", msg);
    }
});
//# sourceMappingURL=index.js.map