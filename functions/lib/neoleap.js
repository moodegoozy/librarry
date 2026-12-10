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
exports.neoleapDetectCipher = exports.neoleapCallback = exports.neoleapCreatePayment = exports.neoleapTestConnection = exports.neoleapGetSettings = exports.neoleapSaveSettings = void 0;
/**
 * بوابة نيوليب — الجانب الخادمي.
 *
 * نفس النموذج الأمني المستخدم مع تاب: العميل لا ينشئ طلباً مدفوعاً أبداً.
 * بيانات الطلب تُحفظ في `pending_payments/{reference}` قبل التحويل للبوابة،
 * والطلب يُنشأ ويُعلّم مدفوعاً في `neoleapCallback` فقط بعد أن تؤكد البوابة
 * الدفع بردّ مشفّر بمفتاحنا.
 */
const functions = __importStar(require("firebase-functions"));
const admin = __importStar(require("firebase-admin"));
const neoleapClient_1 = require("./neoleapClient");
const db = () => admin.firestore();
const SETTINGS_DOC = "settings/neoleap";
const STORE_URL = "https://jaboore.com";
const CALLBACK_BASE = "https://us-central1-jabouri-digital-library.cloudfunctions.net/neoleapCallback";
/**
 * نيوليب تحجب أي عنوان IP غير مُسجَّل لديها (متطلب ساما)، ودوال Firebase
 * تخرج بعناوين متغيّرة. لذلك تُمرَّر اتصالاتها عبر موصل VPC مرتبط بـ Cloud NAT
 * يحمل عنواناً ثابتاً مسجّلاً لدى نيوليب.
 *
 * الموصل **اختياري عمداً**: اسمه يُقرأ من `functions/.env`
 * (NEOLEAP_VPC_CONNECTOR)، وإذا كان فارغاً تُنشر الدوال بلا توجيه شبكي.
 * هذا هو الوضع الحالي: العنوان الثابت و Cloud NAT والموصل أُلغيت لتوفير
 * تكلفتها الشهرية قبل تأكيد تكامل نيوليب. قبل تشغيل نيوليب فعلياً يجب
 * إعادة إنشائها، وتسجيل العنوان عند نيوليب، ثم ضبط المتغيّر من جديد.
 */
const VPC_CONNECTOR = process.env.NEOLEAP_VPC_CONNECTOR || "";
const egressOptions = VPC_CONNECTOR
    ? {
        vpcConnector: VPC_CONNECTOR,
        // كل الخروج يمر عبر NAT ليظهر العنوان الثابت المسجّل لدى نيوليب
        vpcConnectorEgressSettings: "ALL_TRAFFIC",
    }
    : {};
async function requireAdmin(auth) {
    var _a;
    if (!auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    const snap = await db().doc(`users/${auth.uid}`).get();
    if (((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.role) !== "admin") {
        throw new functions.https.HttpsError("permission-denied", "صلاحية الأدمن مطلوبة");
    }
}
async function loadConfig() {
    const snap = await db().doc(SETTINGS_DOC).get();
    const data = snap.data() || {};
    const config = {
        tranportalId: String(data.tranportalId || process.env.NEOLEAP_TRANPORTAL_ID || ""),
        tranportalPassword: String(data.tranportalPassword || process.env.NEOLEAP_TRANPORTAL_PASSWORD || ""),
        resourceKey: String(data.resourceKey || process.env.NEOLEAP_RESOURCE_KEY || ""),
        terminalId: String(data.terminalId || ""),
        merchantId: String(data.merchantId || ""),
        hostedUrl: String(data.hostedUrl || "https://securepayments.neoleap.com.sa/pg/payment/hosted.htm"),
        tranportalUrl: String(data.tranportalUrl ||
            "https://securepayments.neoleap.com.sa/pg/payment/tranportal.htm"),
        currencyCode: String(data.currencyCode || neoleapClient_1.SAR_CURRENCY_CODE),
        cipherMode: (data.cipherMode || "aes-256-raw"),
        iv: String(data.iv || neoleapClient_1.DEFAULT_IV),
        enabled: data.enabled === true,
    };
    if (!config.tranportalId || !config.tranportalPassword || !config.resourceKey) {
        throw new functions.https.HttpsError("failed-precondition", "إعدادات نيوليب غير مكتملة. أدخلها من لوحة التحكم → الإعدادات.");
    }
    return config;
}
/** يخفي المفاتيح قبل إرجاعها للوحة التحكم */
const mask = (value) => !value ? "" : `••••••••${value.slice(-4)}`;
// ==================== الإعدادات ====================
exports.neoleapSaveSettings = functions.https.onCall(async (data, context) => {
    var _a;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const updates = {
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    // الحقول الحساسة تُحدَّث فقط إذا أُرسلت فعلاً (لا تُمسح بالحفظ)
    for (const field of [
        "tranportalId",
        "tranportalPassword",
        "resourceKey",
        "terminalId",
        "merchantId",
        "hostedUrl",
        "tranportalUrl",
        "currencyCode",
        "cipherMode",
        "iv",
    ]) {
        const value = data === null || data === void 0 ? void 0 : data[field];
        if (typeof value === "string" && value.trim()) {
            updates[field] = value.trim();
        }
    }
    if (typeof (data === null || data === void 0 ? void 0 : data.enabled) === "boolean")
        updates.enabled = data.enabled;
    await db().doc(SETTINGS_DOC).set(updates, { merge: true });
    // صفحة الدفع تقرأ settings/store العام فقط، فننسخ حالة التفعيل إليه.
    // المفاتيح تبقى في settings/neoleap المحمي بصلاحية الأدمن.
    if (typeof (data === null || data === void 0 ? void 0 : data.enabled) === "boolean") {
        await db()
            .doc("settings/store")
            .set({ payments: { neoleapEnabled: data.enabled } }, { merge: true });
    }
    return { ok: true };
});
exports.neoleapGetSettings = functions.https.onCall(async (_data, context) => {
    var _a;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const snap = await db().doc(SETTINGS_DOC).get();
    const data = snap.data() || {};
    return {
        tranportalId: data.tranportalId || "",
        tranportalPassword: mask(String(data.tranportalPassword || "")),
        resourceKey: mask(String(data.resourceKey || "")),
        terminalId: data.terminalId || "",
        merchantId: data.merchantId || "",
        hostedUrl: data.hostedUrl ||
            "https://securepayments.neoleap.com.sa/pg/payment/hosted.htm",
        tranportalUrl: data.tranportalUrl ||
            "https://securepayments.neoleap.com.sa/pg/payment/tranportal.htm",
        currencyCode: data.currencyCode || neoleapClient_1.SAR_CURRENCY_CODE,
        cipherMode: data.cipherMode || "aes-256-raw",
        iv: data.iv || neoleapClient_1.DEFAULT_IV,
        enabled: data.enabled === true,
        configured: !!(data.tranportalId && data.tranportalPassword && data.resourceKey),
        /** عنوان الرد الذي يجب تسجيله لدى نيوليب */
        callbackUrl: CALLBACK_BASE,
    };
});
/**
 * اختبار الاتصال: يميّز بين حجب الشبكة (الـ IP غير مُفعَّل لدى نيوليب)
 * وبين خطأ في البيانات — وهذا الفرق هو أهم ما يحتاجه التاجر أثناء الإعداد.
 */
exports.neoleapTestConnection = functions.runWith(egressOptions).https.onCall(async (_data, context) => {
    var _a;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const config = await loadConfig();
    try {
        const probe = (0, neoleapClient_1.buildTrandataString)({
            id: config.tranportalId,
            password: config.tranportalPassword,
            action: "8", // استعلام
            currencyCode: config.currencyCode,
            trackId: `probe-${Date.now()}`,
        });
        const raw = await (0, neoleapClient_1.postToGateway)(config.tranportalUrl, config, probe);
        return {
            ok: true,
            reachable: true,
            message: "وصلنا لخادم نيوليب واستلمنا رداً.",
            response: raw.slice(0, 300),
        };
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const networkBlocked = /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|network|timeout/i.test(message);
        return {
            ok: false,
            reachable: !networkBlocked,
            message: networkBlocked
                ? "تعذّر الوصول لخادم نيوليب — غالباً عنوان IP غير مُفعَّل لديهم بعد."
                : `الخادم ردّ لكن بخطأ: ${message}`,
            error: message.slice(0, 300),
        };
    }
});
// ==================== بدء الدفع ====================
exports.neoleapCreatePayment = functions.runWith(egressOptions).https.onCall(async (data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول لإتمام الدفع");
    }
    const config = await loadConfig();
    if (!config.enabled) {
        throw new functions.https.HttpsError("failed-precondition", "الدفع عبر نيوليب غير مفعّل حالياً");
    }
    const amount = Number(data === null || data === void 0 ? void 0 : data.amount);
    const orderReference = String((data === null || data === void 0 ? void 0 : data.orderReference) || "").trim();
    if (!isFinite(amount) || amount <= 0) {
        throw new functions.https.HttpsError("invalid-argument", "مبلغ غير صالح");
    }
    if (!orderReference) {
        throw new functions.https.HttpsError("invalid-argument", "مرجع الطلب مطلوب");
    }
    // بيانات الطلب تُحفظ هنا، ولا يُنشأ الطلب إلا بعد تأكيد الدفع
    await db().doc(`pending_payments/${orderReference}`).set({
        orderData: (data === null || data === void 0 ? void 0 : data.orderData) || {},
        userId: context.auth.uid,
        amount,
        gateway: "neoleap",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    try {
        const result = await (0, neoleapClient_1.createPayment)(config, {
            amount,
            orderReference,
            responseUrl: `${CALLBACK_BASE}?ref=${encodeURIComponent(orderReference)}`,
            errorUrl: `${CALLBACK_BASE}?ref=${encodeURIComponent(orderReference)}&failed=1`,
            customerName: String((data === null || data === void 0 ? void 0 : data.customerName) || ""),
            customerEmail: String((data === null || data === void 0 ? void 0 : data.customerEmail) || ""),
            description: String((data === null || data === void 0 ? void 0 : data.description) || "طلب من متجر جبوري"),
        });
        await db().doc(`pending_payments/${orderReference}`).set({ paymentId: result.paymentId }, { merge: true });
        return {
            ok: true,
            paymentId: result.paymentId,
            redirectUrl: result.redirectUrl,
        };
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`neoleapCreatePayment فشل للطلب ${orderReference}:`, message);
        throw new functions.https.HttpsError("internal", /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH/i.test(message)
            ? "تعذّر الاتصال ببوابة الدفع. حاول لاحقاً أو اختر وسيلة دفع أخرى."
            : "تعذّر بدء عملية الدفع. حاول مرة أخرى.");
    }
});
/**
 * إنشاء/تعليم الطلب مدفوعاً — idempotent، ومعرّف الطلب هو المرجع نفسه
 * فلا تتكرر الطلبات لو وصل الرد مرتين.
 */
async function ensureNeoleapOrderPaid(reference, payment) {
    var _a;
    const orderRef = db().doc(`orders/${reference}`);
    const existing = await orderRef.get();
    if (existing.exists) {
        if (((_a = existing.data()) === null || _a === void 0 ? void 0 : _a.paymentStatus) !== "paid") {
            await orderRef.update({
                paymentStatus: "paid",
                neoleapPaymentId: payment.paymentId || null,
                neoleapTransactionId: payment.transactionId || null,
                paidAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        return;
    }
    const pendingSnap = await db().doc(`pending_payments/${reference}`).get();
    const pending = pendingSnap.data();
    if (!(pending === null || pending === void 0 ? void 0 : pending.orderData)) {
        console.warn(`ensureNeoleapOrderPaid: لا توجد بيانات طلب معلّق لـ ${reference}`);
        return;
    }
    await orderRef.set({
        ...pending.orderData,
        userId: pending.userId,
        paymentMethod: "neoleap",
        paymentStatus: "paid",
        neoleapPaymentId: payment.paymentId || null,
        neoleapTransactionId: payment.transactionId || null,
        neoleapAuthCode: payment.authCode || null,
        paidAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await db().doc(`pending_payments/${reference}`).delete().catch(() => undefined);
}
/**
 * عنوان الرد (responseURL/errorURL). نيوليب ترسل النتيجة مشفّرة بمفتاحنا،
 * فنفكّها هنا ولا نثق بأي قيمة ظاهرة في الرابط، ثم نحوّل العميل لصفحة النتيجة.
 */
exports.neoleapCallback = functions.https.onRequest(async (req, res) => {
    const bodyData = (req.body || {});
    const queryData = req.query;
    const reference = String(bodyData.ref || queryData.ref || bodyData.trackId || "").trim();
    const encrypted = String(bodyData.trandata || queryData.trandata || "").trim();
    const redirect = (status, extra = "") => {
        res.redirect(303, `${STORE_URL}/checkout?neoleap=${status}&ref=${encodeURIComponent(reference)}${extra}`);
    };
    try {
        if (!encrypted) {
            console.warn(`neoleapCallback: رد بلا trandata للمرجع ${reference}`);
            redirect("failed");
            return;
        }
        const config = await loadConfig();
        const result = (0, neoleapClient_1.parsePaymentResult)(encrypted, config);
        // المرجع من داخل الرد المشفّر أوثق من معامل الرابط
        const trustedReference = result.trackId || reference;
        if (result.success && trustedReference) {
            await ensureNeoleapOrderPaid(trustedReference, {
                paymentId: result.paymentId,
                transactionId: result.transactionId,
                authCode: result.authCode,
            });
            console.log(`نيوليب: نجح الدفع للطلب ${trustedReference} (${result.result})`);
            redirect("success");
            return;
        }
        console.warn(`نيوليب: فشل الدفع للطلب ${trustedReference} — ${result.result || "?"} ${result.error || ""}`);
        redirect("failed");
    }
    catch (error) {
        console.error(`neoleapCallback خطأ للمرجع ${reference}:`, error);
        redirect("failed");
    }
});
/**
 * أداة تشخيص لمرة واحدة: تحدد وضع التشفير الصحيح من رد مشفّر حقيقي،
 * وتحفظه في الإعدادات. تُستخدم بعد أول عملية اختبار حين يصل دليل الربط.
 */
exports.neoleapDetectCipher = functions.https.onCall(async (data, context) => {
    var _a, _b, _c;
    await requireAdmin((_a = context.auth) !== null && _a !== void 0 ? _a : undefined);
    const sample = String((data === null || data === void 0 ? void 0 : data.encryptedSample) || "").trim();
    if (!sample) {
        throw new functions.https.HttpsError("invalid-argument", "أرسل نص trandata المشفّر من رد البوابة");
    }
    const snap = await db().doc(SETTINGS_DOC).get();
    const resourceKey = String(((_b = snap.data()) === null || _b === void 0 ? void 0 : _b.resourceKey) || "");
    const iv = String(((_c = snap.data()) === null || _c === void 0 ? void 0 : _c.iv) || neoleapClient_1.DEFAULT_IV);
    if (!resourceKey) {
        throw new functions.https.HttpsError("failed-precondition", "مفتاح الحساب غير محفوظ في الإعدادات");
    }
    const mode = (0, neoleapClient_1.detectCipherMode)(sample, resourceKey, iv);
    if (!mode) {
        return { ok: false, message: "لم ينجح أي وضع تشفير مع هذا النص" };
    }
    await db().doc(SETTINGS_DOC).set({ cipherMode: mode }, { merge: true });
    return { ok: true, cipherMode: mode, message: `الوضع الصحيح: ${mode}` };
});
//# sourceMappingURL=neoleap.js.map