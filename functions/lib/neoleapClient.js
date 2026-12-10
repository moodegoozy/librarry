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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SAR_CURRENCY_CODE = exports.DEFAULT_IV = void 0;
exports.encryptTrandata = encryptTrandata;
exports.decryptTrandata = decryptTrandata;
exports.buildTrandataString = buildTrandataString;
exports.parseTrandataString = parseTrandataString;
exports.parsePaymentInitResponse = parsePaymentInitResponse;
exports.postToGateway = postToGateway;
exports.createPayment = createPayment;
exports.parsePaymentResult = parsePaymentResult;
exports.detectCipherMode = detectCipherMode;
/**
 * عميل بوابة نيوليب (NeoLeap) — بروتوكول Tranportal.
 *
 * الفكرة: نبني سلسلة `key=value&...` ونشفّرها AES-CBC بمفتاح الحساب
 * (Terminal Resource Key) ونرسلها في حقل `trandata`. البوابة ترد بسطر
 * `paymentId:paymentURL` فنحوّل العميل لصفحة الدفع، ثم ترجع النتيجة
 * مشفّرة بنفس الطريقة إلى عنوان الرد عندنا.
 *
 * ⚠️ حجم المفتاح غير مؤكد حتى يصل دليل الربط الرسمي: المصادر المتاحة
 * تختلف بين AES-256 (المفتاح كما هو) و AES-128 (أول ١٦ محرفاً أو بعد فك
 * الترميز السداسي). لذلك الوضع قابل للتبديل من الإعدادات بلا نشر جديد،
 * و`detectCipherMode` يجرّب الأوضاع لتحديد الصحيح بعد فتح الـ IP.
 */
const crypto = __importStar(require("crypto"));
const node_fetch_1 = __importDefault(require("node-fetch"));
/** IV الثابت المستخدم في تطبيقات Tranportal */
exports.DEFAULT_IV = "PGKEYENCDECIVSPC";
/** ريال سعودي حسب ISO 4217 */
exports.SAR_CURRENCY_CODE = "682";
/** يحضّر مفتاح AES حسب الوضع المختار */
function buildKey(resourceKey, mode) {
    switch (mode) {
        case "aes-128-hex":
            // المفتاح مكتوب بالنظام السداسي: ٣٢ محرفاً = ١٦ بايت
            return Buffer.from(resourceKey, "hex");
        case "aes-128-raw":
            return Buffer.from(resourceKey.slice(0, 16), "utf8");
        case "aes-256-raw":
        default:
            return Buffer.from(resourceKey, "utf8");
    }
}
function algorithmFor(mode) {
    return mode === "aes-256-raw" ? "aes-256-cbc" : "aes-128-cbc";
}
function encryptTrandata(plain, resourceKey, mode = "aes-256-raw", iv = exports.DEFAULT_IV) {
    const cipher = crypto.createCipheriv(algorithmFor(mode), buildKey(resourceKey, mode), Buffer.from(iv, "utf8"));
    return Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]).toString("hex");
}
function decryptTrandata(encrypted, resourceKey, mode = "aes-256-raw", iv = exports.DEFAULT_IV) {
    const decipher = crypto.createDecipheriv(algorithmFor(mode), buildKey(resourceKey, mode), Buffer.from(iv, "utf8"));
    return Buffer.concat([
        decipher.update(Buffer.from(encrypted, "hex")),
        decipher.final(),
    ]).toString("utf8");
}
/** يبني سلسلة البارامترات بترميز URL كما تتوقعها البوابة */
function buildTrandataString(params) {
    return Object.entries(params)
        .filter(([, value]) => value !== undefined && value !== "")
        .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
        .join("&");
}
/** يفك سلسلة البارامترات الراجعة إلى كائن */
function parseTrandataString(text) {
    const result = {};
    for (const pair of text.split("&")) {
        const index = pair.indexOf("=");
        if (index === -1)
            continue;
        const key = pair.slice(0, index).trim();
        const value = pair.slice(index + 1);
        if (key)
            result[key] = decodeURIComponent(value.replace(/\+/g, " "));
    }
    return result;
}
/**
 * رد البوابة على طلب بدء الدفع يأتي بصيغة `paymentId:paymentURL`.
 * أي صيغة أخرى تعني خطأ (رمز خطأ أو رسالة نصية) فنرفعه كما هو.
 */
function parsePaymentInitResponse(raw) {
    const text = (raw || "").trim();
    const separator = text.indexOf(":");
    if (separator === -1 || /error|invalid|not\s*allowed/i.test(text)) {
        throw new Error(`رد غير متوقع من بوابة نيوليب: ${text.slice(0, 300)}`);
    }
    const paymentId = text.slice(0, separator).trim();
    const paymentUrl = text.slice(separator + 1).trim();
    if (!paymentId || !/^https?:\/\//i.test(paymentUrl)) {
        throw new Error(`رد غير متوقع من بوابة نيوليب: ${text.slice(0, 300)}`);
    }
    const joiner = paymentUrl.includes("?") ? "&" : "?";
    return {
        paymentId,
        paymentUrl,
        redirectUrl: `${paymentUrl}${joiner}PaymentID=${encodeURIComponent(paymentId)}`,
        raw: text,
    };
}
/** يرسل طلباً مشفّراً للبوابة ويعيد النص الخام للرد */
async function postToGateway(url, config, trandataPlain) {
    const mode = config.cipherMode || "aes-256-raw";
    const trandata = encryptTrandata(trandataPlain, config.resourceKey, mode, config.iv || exports.DEFAULT_IV);
    const body = new URLSearchParams({
        trandata,
        tranportalId: config.tranportalId,
        responseURL: "",
        errorURL: "",
    });
    // responseURL/errorURL تُرسل داخل trandata أيضاً؛ نتركها فارغة هنا
    body.delete("responseURL");
    body.delete("errorURL");
    const response = await (0, node_fetch_1.default)(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        // البوابة بطيئة أحياناً، والمهلة القصيرة تُفشل عمليات سليمة
        timeout: 30000,
    });
    const text = await response.text();
    if (!response.ok) {
        throw new Error(`بوابة نيوليب ردّت ${response.status}: ${text.slice(0, 300)}`);
    }
    return text;
}
/**
 * بدء عملية دفع: يبني البارامترات، يشفّرها، يرسلها، ويعيد رابط التحويل.
 * `action=1` تعني Purchase (خصم مباشر) في بروتوكول Tranportal.
 */
async function createPayment(config, input) {
    const trandataPlain = buildTrandataString({
        id: config.tranportalId,
        password: config.tranportalPassword,
        action: "1",
        currencyCode: config.currencyCode || exports.SAR_CURRENCY_CODE,
        amt: input.amount.toFixed(2),
        trackId: input.orderReference,
        responseURL: input.responseUrl,
        errorURL: input.errorUrl,
        udf1: input.customerName,
        udf2: input.customerEmail,
        udf3: input.description,
        langid: "AR",
    });
    const raw = await postToGateway(config.hostedUrl, config, trandataPlain);
    return parsePaymentInitResponse(raw);
}
/** النتائج التي تعني نجاح العملية في Tranportal */
const SUCCESS_RESULTS = ["CAPTURED", "APPROVED", "SUCCESS", "SUCCESSFUL"];
/** يفك تشفير رد البوابة ويحدد هل نجحت العملية */
function parsePaymentResult(encryptedTrandata, config) {
    const mode = config.cipherMode || "aes-256-raw";
    const decrypted = decryptTrandata(encryptedTrandata, config.resourceKey, mode, config.iv || exports.DEFAULT_IV);
    const fields = parseTrandataString(decrypted);
    const result = (fields.result || fields.Result || "").toUpperCase();
    return {
        success: SUCCESS_RESULTS.includes(result),
        paymentId: fields.paymentid || fields.PaymentID || fields.paymentId,
        trackId: fields.trackid || fields.TrackID || fields.trackId,
        transactionId: fields.tranid || fields.TranID,
        authCode: fields.auth || fields.Auth,
        amount: fields.amt || fields.Amt,
        result: result || undefined,
        error: fields.ErrorText || fields.errorText || fields.Error,
        fields,
    };
}
/**
 * يحدد وضع التشفير الصحيح بتجربة الأوضاع على نص مشفّر معروف.
 * يُستخدم مرة واحدة بعد فتح الـ IP بدل تخمين الإعداد.
 */
function detectCipherMode(encryptedSample, resourceKey, iv = exports.DEFAULT_IV) {
    const modes = ["aes-256-raw", "aes-128-hex", "aes-128-raw"];
    for (const mode of modes) {
        try {
            const text = decryptTrandata(encryptedSample, resourceKey, mode, iv);
            // النص السليم يحوي أزواج key=value قابلة للقراءة
            if (/^[\x20-\x7E&=%.\-_:/]+$/.test(text) && text.includes("=")) {
                return mode;
            }
        }
        catch (_a) {
            // وضع خاطئ — نجرّب التالي
        }
    }
    return null;
}
//# sourceMappingURL=neoleapClient.js.map