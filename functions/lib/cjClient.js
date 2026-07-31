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
exports.CJApiError = void 0;
exports.searchProducts = searchProducts;
exports.getProductDetail = getProductDetail;
exports.getProductVariants = getProductVariants;
exports.getProductInventory = getProductInventory;
exports.getCJCategories = getCJCategories;
exports.createCJOrder = createCJOrder;
exports.confirmCJOrder = confirmCJOrder;
exports.payCJOrderBalance = payCJOrderBalance;
exports.listCJOrders = listCJOrders;
exports.queryCJOrder = queryCJOrder;
exports.calculateFreight = calculateFreight;
exports.getTrackingInfo = getTrackingInfo;
exports.canShipTo = canShipTo;
exports.resolveLogistic = resolveLogistic;
exports.getCJBalance = getCJBalance;
exports.testConnection = testConnection;
exports.logout = logout;
const node_fetch_1 = __importDefault(require("node-fetch"));
const admin = __importStar(require("firebase-admin"));
const CJ_BASE_URL = "https://developers.cjdropshipping.com/api2.0/v1";
const SETTINGS_DOC = "settings/cjDropshipping";
/**
 * قيود CJ الرسمية (من التوثيق):
 * - التوكن صالح ١٥ يوماً، وتوكن التجديد ١٨٠ يوماً.
 * - نقطة getAccessToken محدودة بطلب واحد في الثانية (QPS=1)، والخادم يُعيد
 *   نفس التوكن خلال ٢٤ ساعة لنفس الحساب.
 * - حد الحساب المجاني طلب واحد/ثانية (Plus=2، Prime=4، Advanced=6).
 * المرجع: developers.cjdropshipping.com/en/api/api2/standard/limit.html
 */
const DEFAULT_REQUESTS_PER_SECOND = 1;
// هامش أمان: الإرسال على حد المعدّل بالضبط يُرفض أحياناً (فروق التوقيت
// بين خادمنا وخادم CJ)، فنُبطئ ١٠٪ عن الحد المسموح.
const RATE_SAFETY_FACTOR = 1.1;
// نجدّد التوكن قبل انتهائه بساعة تفادياً لانتهائه أثناء طلب جارٍ
const TOKEN_EXPIRY_BUFFER_MS = 60 * 60 * 1000;
const MAX_RETRIES = 3;
/** خطأ يحمل تفاصيل استجابة CJ لتشخيص أدق */
class CJApiError extends Error {
    constructor(message, code, httpStatus, endpoint) {
        super(message);
        this.code = code;
        this.httpStatus = httpStatus;
        this.endpoint = endpoint;
        this.name = "CJApiError";
    }
}
exports.CJApiError = CJApiError;
// ==================== ذاكرة التوكن ====================
// نسخة في الذاكرة تعيش مع نسخة الدالة (Cloud Functions تُعيد استخدامها)،
// فتقلّ قراءات Firestore وطلبات المصادقة بشكل كبير.
let cachedToken = null;
// طلب مصادقة واحد فقط في اللحظة الواحدة — يمنع تدافع الطلبات المتزامنة
// على نقطة getAccessToken المحدودة بـ QPS=1.
let tokenInFlight = null;
// ==================== منظّم معدّل الطلبات ====================
// نُسلسل الطلبات ونضمن فاصلاً زمنياً بينها احتراماً لحد الحساب.
let lastRequestAt = 0;
let requestChain = Promise.resolve();
let minIntervalMs = (1000 / DEFAULT_REQUESTS_PER_SECOND) * RATE_SAFETY_FACTOR;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** ينفّذ المهمة ضمن الطابور مع احترام الفاصل الزمني */
function schedule(task) {
    const run = requestChain.then(async () => {
        const wait = lastRequestAt + minIntervalMs - Date.now();
        if (wait > 0)
            await sleep(wait);
        lastRequestAt = Date.now();
        return task();
    });
    // نُبقي السلسلة حيّة حتى لو فشلت المهمة الحالية
    requestChain = run.catch(() => undefined);
    return run;
}
async function readSettings() {
    const snap = await admin.firestore().doc(SETTINGS_DOC).get();
    const settings = (snap.data() || {});
    if (settings.requestsPerSecond && settings.requestsPerSecond > 0) {
        minIntervalMs = (1000 / settings.requestsPerSecond) * RATE_SAFETY_FACTOR;
    }
    return settings;
}
async function persistTokens(tokens) {
    await admin
        .firestore()
        .doc(SETTINGS_DOC)
        .set({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        tokenExpiresAt: new Date(tokens.accessTokenExpiryDate),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    cachedToken = {
        value: tokens.accessToken,
        expiresAt: new Date(tokens.accessTokenExpiryDate).getTime(),
    };
}
/** الحصول على توكن صالح — مع ذاكرة، وحماية من التدافع، وهامش أمان */
async function getValidAccessToken(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh &&
        cachedToken &&
        cachedToken.expiresAt - TOKEN_EXPIRY_BUFFER_MS > now) {
        return cachedToken.value;
    }
    // طلب واحد فقط يتولّى التجديد، والبقية تنتظر نتيجته
    if (tokenInFlight)
        return tokenInFlight;
    tokenInFlight = (async () => {
        try {
            const settings = await readSettings();
            if (!settings.apiKey) {
                throw new CJApiError("بيانات CJ غير مُعدة. يرجى إدخال مفتاح API في إعدادات CJ.");
            }
            // التوكن المحفوظ في Firestore قد يكون صالحاً (نسخة أخرى جدّدته)
            if (!forceRefresh && settings.accessToken && settings.tokenExpiresAt) {
                const raw = settings.tokenExpiresAt;
                const expiry = typeof raw === "object" && raw !== null && "toDate" in raw && raw.toDate
                    ? raw.toDate()
                    : new Date(raw);
                if (expiry.getTime() - TOKEN_EXPIRY_BUFFER_MS > now) {
                    cachedToken = {
                        value: settings.accessToken,
                        expiresAt: expiry.getTime(),
                    };
                    return settings.accessToken;
                }
            }
            // نحاول التجديد أولاً (أخف من مصادقة كاملة)
            if (settings.refreshToken) {
                try {
                    const refreshed = await refreshAccessToken(settings.refreshToken);
                    await persistTokens(refreshed);
                    return refreshed.accessToken;
                }
                catch (error) {
                    console.warn("CJ: فشل تجديد التوكن، سنطلب توكناً جديداً:", error instanceof Error ? error.message : error);
                }
            }
            const tokens = await getNewAccessToken(settings.apiKey, settings.email);
            await persistTokens(tokens);
            return tokens.accessToken;
        }
        finally {
            tokenInFlight = null;
        }
    })();
    return tokenInFlight;
}
/**
 * طلب توكن جديد.
 * التوثيق الحالي يستخدم { apiKey } فقط، لكن الحسابات القديمة قد تتطلب
 * { email, password } — نجرّب الصيغة الرسمية ثم نرجع للقديمة عند الفشل.
 */
async function getNewAccessToken(apiKey, email) {
    const attempt = async (payload, label) => {
        const response = await schedule(() => (0, node_fetch_1.default)(`${CJ_BASE_URL}/authentication/getAccessToken`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        }));
        const data = (await response.json());
        if (!data.result || data.code !== 200 || !data.data) {
            throw new CJApiError(`فشل الحصول على توكن CJ (${label}): ${data.message || "خطأ غير معروف"}`, data.code, response.status, "/authentication/getAccessToken");
        }
        return data.data;
    };
    try {
        return await attempt({ apiKey }, "apiKey");
    }
    catch (error) {
        if (!email)
            throw error;
        console.warn("CJ: صيغة apiKey فشلت، نجرّب صيغة البريد/كلمة المرور القديمة");
        return attempt({ email, password: apiKey }, "email+password");
    }
}
async function refreshAccessToken(refreshToken) {
    const response = await schedule(() => (0, node_fetch_1.default)(`${CJ_BASE_URL}/authentication/refreshAccessToken`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
    }));
    const data = (await response.json());
    if (!data.result || data.code !== 200 || !data.data) {
        throw new CJApiError(`فشل تجديد توكن CJ: ${data.message || "خطأ غير معروف"}`, data.code, response.status, "/authentication/refreshAccessToken");
    }
    return data.data;
}
/**
 * أكواد أخطاء CJ الرسمية:
 *   1600001 توكن/مفتاح غير صالح
 *   1600100 الواجهة معطّلة مؤقتاً
 *   1600200 تجاوز حد الطلبات   ·   1600201 استنفاد الحصة
 *   1600300 خطأ في المعاملات (لا فائدة من إعادة المحاولة)
 * المرجع: developers.cjdropshipping.com/en/api/api2/standard/ps-code.html
 */
const CJ_CODE_INVALID_TOKEN = 1600001;
const CJ_CODE_OFFLINE = 1600100;
const CJ_CODE_RATE_LIMIT = 1600200;
const CJ_CODE_QUOTA_EXCEEDED = 1600201;
/** هل الخطأ يستحق إعادة المحاولة؟ (تجاوز حد، أو خطأ خادم مؤقت) */
function isRetryable(httpStatus, code) {
    if (httpStatus === 429 || httpStatus >= 500)
        return true;
    return (code === CJ_CODE_RATE_LIMIT ||
        code === CJ_CODE_QUOTA_EXCEEDED ||
        code === CJ_CODE_OFFLINE);
}
/** هل الخطأ بسبب توكن منتهٍ/غير صالح؟ */
function isAuthError(httpStatus, code, message) {
    if (httpStatus === 401 || httpStatus === 403)
        return true;
    if (code === CJ_CODE_INVALID_TOKEN)
        return true;
    // احتياط نصّي مُقيَّد — لا يلتقط رسائل تجاوز الحد بالخطأ
    const m = (message || "").toLowerCase();
    return (m.includes("access token") &&
        (m.includes("expire") || m.includes("invalid")));
}
/**
 * طلب عام إلى CJ — يمر عبر منظّم المعدّل، ويعيد المحاولة تلقائياً عند
 * تجاوز الحد أو أخطاء الخادم، ويعيد المصادقة مرة واحدة عند انتهاء التوكن.
 */
async function cjRequest(endpoint, method = "GET", body, queryParams) {
    let url = `${CJ_BASE_URL}${endpoint}`;
    if (queryParams) {
        url += `?${new URLSearchParams(queryParams).toString()}`;
    }
    let reAuthed = false;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const token = await getValidAccessToken(reAuthed);
        const options = {
            method,
            headers: {
                "Content-Type": "application/json",
                "CJ-Access-Token": token,
            },
        };
        if (body && (method === "POST" || method === "PATCH")) {
            options.body = JSON.stringify(body);
        }
        const response = await schedule(() => (0, node_fetch_1.default)(url, options));
        let data;
        try {
            data = (await response.json());
        }
        catch (_a) {
            throw new CJApiError(`رد غير صالح من CJ (HTTP ${response.status})`, undefined, response.status, endpoint);
        }
        // نُسجّل رد CJ عند الفشل — بدونه يستحيل تشخيص سبب الرفض
        if (!data.result) {
            console.warn(`CJ ${endpoint} rejected:`, JSON.stringify({
                httpStatus: response.status,
                code: data.code,
                message: data.message,
            }));
        }
        // توكن منتهٍ — نعيد المصادقة ونحاول مرة واحدة
        if (!reAuthed &&
            isAuthError(response.status, data.code, data.message)) {
            console.warn(`CJ: توكن غير صالح على ${endpoint} — إعادة مصادقة`);
            cachedToken = null;
            reAuthed = true;
            continue;
        }
        // تجاوز حد أو خطأ خادم — تراجع أسّي
        if (attempt < MAX_RETRIES &&
            isRetryable(response.status, data.code)) {
            const backoff = 2 ** attempt * 1000;
            console.warn(`CJ: ${endpoint} تجاوز الحد/خطأ مؤقت (HTTP ${response.status}) — إعادة المحاولة بعد ${backoff}ms`);
            await sleep(backoff);
            continue;
        }
        if (!response.ok) {
            throw new CJApiError(`فشل طلب CJ: ${data.message || `HTTP ${response.status}`}`, data.code, response.status, endpoint);
        }
        return data;
    }
    throw new CJApiError(`فشل طلب CJ بعد ${MAX_RETRIES} محاولات: ${endpoint}`, undefined, undefined, endpoint);
}
// ==================== Products ====================
async function searchProducts(params) {
    return cjRequest("/product/list", "GET", undefined, {
        pageNum: String(params.pageNum || 1),
        pageSize: String(params.pageSize || 20),
        ...(params.productNameEn && { productNameEn: params.productNameEn }),
        ...(params.categoryKeyword && { categoryKeyword: params.categoryKeyword }),
        ...(params.categoryId && { categoryId: params.categoryId }),
    });
}
async function getProductDetail(pid) {
    return cjRequest("/product/query", "GET", undefined, { pid });
}
async function getProductVariants(pid) {
    return cjRequest("/product/variant/query", "GET", undefined, { pid });
}
async function getProductInventory(vid) {
    return cjRequest("/product/stock/queryByVid", "GET", undefined, { vid });
}
async function getCJCategories() {
    return cjRequest("/product/getCategory", "GET");
}
// ==================== Orders ====================
async function createCJOrder(orderData) {
    const { payType = 3, ...rest } = orderData;
    return cjRequest("/shopping/order/createOrderV2", "POST", {
        ...rest,
        payType,
    });
}
/**
 * تأكيد الطلب — ينقله من حالة السلة إلى مؤكَّد، وهي خطوة لازمة قبل الدفع.
 * بدونها يبقى الطلب معلّقاً في CJ ولا يُنفَّذ أبداً.
 */
async function confirmCJOrder(orderId) {
    return cjRequest("/shopping/order/confirmOrder", "PATCH", { orderId });
}
/**
 * دفع الطلب من رصيد الحساب — الخطوة التي تُطلق التنفيذ فعلياً.
 * توثيق CJ: «بمجرد اكتمال الدفع يرتّب CJ الشحن من تلقاء نفسه».
 */
async function payCJOrderBalance(orderId) {
    return cjRequest("/shopping/pay/payBalance", "POST", { orderId });
}
async function listCJOrders(params) {
    return cjRequest("/shopping/order/list", "GET", undefined, {
        pageNum: String(params.pageNum || 1),
        pageSize: String(params.pageSize || 20),
        ...(params.orderStatus && { orderStatus: params.orderStatus }),
    });
}
async function queryCJOrder(orderId) {
    return cjRequest("/shopping/order/getOrderDetail", "GET", undefined, {
        orderId,
    });
}
// ==================== Logistics ====================
async function calculateFreight(params) {
    return cjRequest("/logistic/freightCalculate", "POST", params);
}
// المسار الرسمي هو /logistic/trackInfo — كان مكتوباً getTrackInfo فيفشل دائماً
async function getTrackingInfo(trackNumber) {
    return cjRequest("/logistic/trackInfo", "GET", undefined, { trackNumber });
}
/**
 * هل يمكن شحن هذا المتغيّر إلى الوجهة؟
 *
 * نتحقق من مستودعات فيها مخزون فعلي ثم من مستودعين شائعين. منتج بلا أي
 * خيار شحن يفشل حتماً عند الطلب، فالأفضل ألا يدخل المتجر أصلاً.
 */
async function canShipTo(vid, endCountryCode) {
    const candidates = [];
    const add = (code) => {
        const c = (code || "").trim().toUpperCase();
        if (c && !candidates.includes(c))
            candidates.push(c);
    };
    try {
        const inv = (await getProductInventory(vid));
        if ((inv === null || inv === void 0 ? void 0 : inv.result) && Array.isArray(inv.data)) {
            inv.data
                .filter((w) => { var _a; return ((_a = w.totalInventoryNum) !== null && _a !== void 0 ? _a : 0) > 0; })
                .forEach((w) => add(w.countryCode));
        }
    }
    catch (_a) {
        // نكمل بالمستودعات الشائعة
    }
    ["CN", "US"].forEach(add);
    for (const warehouse of candidates) {
        try {
            const res = (await calculateFreight({
                startCountryCode: warehouse,
                endCountryCode,
                products: [{ vid, quantity: 1 }],
            }));
            const options = Array.isArray(res === null || res === void 0 ? void 0 : res.data) ? res.data : [];
            if ((res === null || res === void 0 ? void 0 : res.result) && options.length > 0) {
                const cheapest = Math.min(...options.map((o) => { var _a; return (_a = o.logisticPrice) !== null && _a !== void 0 ? _a : Number.MAX_VALUE; }));
                return {
                    shippable: true,
                    warehouse,
                    cheapest: Number.isFinite(cheapest) ? cheapest : undefined,
                };
            }
        }
        catch (_b) {
            // نجرّب المستودع التالي
        }
    }
    return { shippable: false };
}
/**
 * اختيار شركة شحن صالحة للطلب.
 *
 * لا يمكن تثبيت اسم شركة شحن في الكود: توفّرها يعتمد على المنتج والمستودع
 * وبلد الوجهة، وإن لم تكن متاحة يرفض CJ تأكيد الطلب بـ«Logistic not found».
 * لذا نسأل CJ عن المتاح فعلاً ثم نختار المفضّلة إن وُجدت، وإلا الأرخص.
 */
async function resolveLogistic(params) {
    console.log("CJ freight request:", JSON.stringify({
        end: params.endCountryCode,
        products: params.products,
    }));
    // المستودع المُعدّ قد لا يخزّن هذا المنتج، فنسأل عن مستودعات فيها مخزون
    // فعلي ونجرّبها بالترتيب. الاكتفاء بمستودع ثابت يُرجع قائمة شحن فارغة.
    const candidates = [];
    const addCandidate = (code) => {
        const c = (code || "").trim().toUpperCase();
        if (c && !candidates.includes(c))
            candidates.push(c);
    };
    addCandidate(params.startCountryCode);
    for (const product of params.products) {
        try {
            const inv = (await getProductInventory(product.vid));
            if ((inv === null || inv === void 0 ? void 0 : inv.result) && Array.isArray(inv.data)) {
                inv.data
                    .filter((w) => { var _a; return ((_a = w.totalInventoryNum) !== null && _a !== void 0 ? _a : 0) > 0; })
                    .forEach((w) => addCandidate(w.countryCode));
            }
        }
        catch (error) {
            console.warn(`CJ: تعذّر جلب مخزون ${product.vid} لتحديد المستودع`, error instanceof Error ? error.message : error);
        }
    }
    // مستودعات شائعة كملاذ أخير
    ["CN", "US"].forEach(addCandidate);
    const attempts = [];
    let options = [];
    let warehouse = params.startCountryCode;
    for (const candidate of candidates) {
        const res = (await calculateFreight({
            startCountryCode: candidate,
            endCountryCode: params.endCountryCode,
            products: params.products,
        }));
        const found = Array.isArray(res === null || res === void 0 ? void 0 : res.data) ? res.data : [];
        attempts.push(`${candidate}:${found.length}`);
        if ((res === null || res === void 0 ? void 0 : res.result) && found.length > 0) {
            options = found;
            warehouse = candidate;
            break;
        }
    }
    console.log(`CJ freight attempts (warehouse:options) → ${attempts.join(", ")}`);
    if (options.length === 0) {
        throw new CJApiError(`لا توجد شركة شحن متاحة إلى ${params.endCountryCode}. ` +
            `جُرّبت المستودعات: ${attempts.join(", ")}. ` +
            `تحقّق أن معرّف المتغيّر (vid) صحيح وأن المنتج يُشحن للسعودية.`, undefined, undefined, "/logistic/freightCalculate");
    }
    // المفضّلة إن كانت ضمن المتاح
    if (params.preferred) {
        const match = options.find((o) => o.logisticName &&
            o.logisticName.toLowerCase() === params.preferred.toLowerCase());
        if (match)
            return { logisticName: match.logisticName, options, warehouse };
    }
    // وإلا الأرخص
    const cheapest = options
        .filter((o) => o.logisticName)
        .sort((a, b) => {
        var _a, _b;
        return ((_a = a.logisticPrice) !== null && _a !== void 0 ? _a : Number.MAX_VALUE) -
            ((_b = b.logisticPrice) !== null && _b !== void 0 ? _b : Number.MAX_VALUE);
    })[0];
    return { logisticName: cheapest.logisticName, options, warehouse };
}
// ==================== Payment ====================
async function getCJBalance() {
    return cjRequest("/shopping/pay/getBalance", "GET");
}
// ==================== Test Connection ====================
async function testConnection(email, apiKey) {
    try {
        // إن لم يُرسل مفتاح، نختبر المحفوظ مسبقاً
        let key = apiKey;
        let mail = email;
        if (!key) {
            const saved = await readSettings();
            key = saved.apiKey || "";
            mail = mail || saved.email || "";
        }
        if (!key) {
            return { success: false, message: "مفتاح API مطلوب" };
        }
        const tokens = await getNewAccessToken(key, mail);
        if (!tokens.accessToken) {
            return { success: false, message: "فشل الاتصال - لم يتم استلام توكن" };
        }
        // حفظ الاعتمادات والتوكن بعد النجاح
        await admin
            .firestore()
            .doc(SETTINGS_DOC)
            .set({
            ...(mail && { email: mail }),
            apiKey: key,
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            tokenExpiresAt: new Date(tokens.accessTokenExpiryDate),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        cachedToken = {
            value: tokens.accessToken,
            expiresAt: new Date(tokens.accessTokenExpiryDate).getTime(),
        };
        console.log("CJ connection test SUCCESS - tokens saved");
        return { success: true, message: "تم الاتصال بنجاح مع CJ Dropshipping!" };
    }
    catch (error) {
        const msg = error instanceof Error ? error.message : "خطأ غير متوقع";
        console.error("CJ connection test ERROR:", msg);
        return { success: false, message: msg };
    }
}
/**
 * تسجيل الخروج وإبطال التوكن الحالي لدى CJ.
 * مفيد عند تغيير المفتاح أو تدويره.
 */
async function logout() {
    try {
        const token = cachedToken === null || cachedToken === void 0 ? void 0 : cachedToken.value;
        if (!token)
            return;
        await schedule(() => (0, node_fetch_1.default)(`${CJ_BASE_URL}/authentication/logout`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "CJ-Access-Token": token,
            },
        }));
    }
    catch (error) {
        console.warn("CJ logout error (متجاهَل):", error);
    }
    finally {
        cachedToken = null;
    }
}
//# sourceMappingURL=cjClient.js.map