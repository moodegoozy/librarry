"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.looksEnglish = looksEnglish;
exports.translateToArabic = translateToArabic;
const node_fetch_1 = __importDefault(require("node-fetch"));
/**
 * ترجمة تلقائية مجانية لأسماء المنتجات (إنجليزي → عربي).
 *
 * يستخدم MyMemory: خدمة مجانية بلا مفتاح API، فتعمل دون أي إعداد من
 * صاحب المتجر. الجودة كافية لأسماء المنتجات القصيرة، وتُبقي الرموز
 * التقنية كما هي (USB-C، S24، 256GB).
 *
 * للترجمة الأدق — خصوصاً للأوصاف الطويلة — تبقى الترجمة عبر Claude
 * متاحة من الإعدادات (translateProducts).
 */
const ENDPOINT = "https://api.mymemory.translated.net/get";
// حد الخدمة المجانية للطلب الواحد
const MAX_CHARS = 500;
/** هل النص إنجليزي أصلاً؟ لا نترجم ما هو عربي بالفعل */
function looksEnglish(text) {
    if (!text)
        return false;
    // وجود أي حرف عربي يعني أنه مترجم مسبقاً
    if (/[؀-ۿ]/.test(text))
        return false;
    // نطلب حرفين لاتينيين على الأقل حتى لا نترجم أرقاماً أو رموزاً
    return /[A-Za-z]{2,}/.test(text);
}
/**
 * ترجمة نص واحد. تُرجع null عند الفشل — لا نُفشل العملية الأصلية
 * بسبب خدمة ترجمة خارجية.
 */
async function translateToArabic(text) {
    var _a;
    const clean = (text || "").trim();
    if (!clean || !looksEnglish(clean))
        return null;
    const source = clean.slice(0, MAX_CHARS);
    try {
        const url = `${ENDPOINT}?q=${encodeURIComponent(source)}&langpair=en|ar`;
        const res = await (0, node_fetch_1.default)(url, { timeout: 12000 });
        if (!res.ok) {
            console.warn(`Auto-translate: HTTP ${res.status}`);
            return null;
        }
        const data = (await res.json());
        if (data.quotaFinished) {
            console.warn("Auto-translate: انتهت الحصة المجانية اليوم");
            return null;
        }
        const out = (((_a = data.responseData) === null || _a === void 0 ? void 0 : _a.translatedText) || "").trim();
        // الخدمة تُعيد النص كما هو أو رسالة خطأ عند التعذّر
        if (!out || out.toUpperCase().includes("INVALID") || out === source) {
            return null;
        }
        // نرفض ناتجاً بلا حرف عربي — يعني أن الترجمة لم تحدث فعلاً
        if (!/[؀-ۿ]/.test(out))
            return null;
        return out;
    }
    catch (error) {
        console.warn("Auto-translate failed:", error instanceof Error ? error.message : error);
        return null;
    }
}
//# sourceMappingURL=autoTranslate.js.map