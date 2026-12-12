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
exports.TRANSLATE_BATCH_SIZE = void 0;
exports.translateBatch = translateBatch;
exports.testConnection = testConnection;
const sdk_1 = __importDefault(require("@anthropic-ai/sdk"));
const admin = __importStar(require("firebase-admin"));
/**
 * ترجمة أسماء ووصف منتجات CJ من الإنجليزية إلى العربية عبر Claude API.
 *
 * المنتجات المستوردة من CJ تأتي بأسماء إنجليزية فقط، ومتجرنا عربي بالكامل.
 * نترجم دفعة واحدة في طلب واحد (أوفر وأسرع من طلب لكل منتج).
 */
const SETTINGS_DOC = "settings/ai";
// حجم الدفعة — أسماء المنتجات قصيرة، فدفعة ٢٥ تبقى ضمن حدود مريحة
exports.TRANSLATE_BATCH_SIZE = 25;
let cachedClient = null;
let cachedKey = "";
/** مفتاح Anthropic من Firestore، أو من متغيّرات البيئة كبديل */
async function getApiKey() {
    var _a;
    const snap = await admin.firestore().doc(SETTINGS_DOC).get();
    const key = ((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.anthropicApiKey) || process.env.ANTHROPIC_API_KEY;
    if (!key) {
        throw new Error("مفتاح Anthropic غير مُعد. أضفه في لوحة التحكم → الإعدادات → الذكاء الاصطناعي.");
    }
    return key;
}
async function getClient() {
    const key = await getApiKey();
    if (!cachedClient || cachedKey !== key) {
        cachedClient = new sdk_1.default({ apiKey: key });
        cachedKey = key;
    }
    return cachedClient;
}
const SYSTEM_PROMPT = `أنت مترجم متخصص في أسماء منتجات الإلكترونيات لمتجر سعودي.

القواعد:
- ترجم اسم المنتج إلى عربية طبيعية يبحث بها العميل السعودي فعلاً، لا ترجمة حرفية.
- أبقِ أسماء العلامات التجارية وأرقام الموديلات كما هي بالإنجليزية (مثل: iPhone 15 Pro، Samsung، USB-C، 4K).
- احذف الحشو التسويقي المكرر الشائع في عناوين المنتجات الصينية (Hot Sale، Dropshipping، Free Shipping، 2024 New).
- اجعل الاسم موجزاً وواضحاً: ٣ إلى ٨ كلمات عربية.
- لا تخترع مواصفات غير موجودة في النص الأصلي.
- الوصف: لخّصه في جملة أو جملتين بالعربية تبرز أهم فائدة للعميل. إن كان الوصف الأصلي فارغاً أو مجرد تكرار للاسم، اتركه فارغاً.

أعِد لكل منتج معرّفه كما هو دون تغيير.`;
/** مخطّط الاستجابة — يضمن رجوع JSON صالح بالشكل المطلوب */
const OUTPUT_SCHEMA = {
    type: "object",
    properties: {
        translations: {
            type: "array",
            items: {
                type: "object",
                properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    description: { type: "string" },
                },
                required: ["id", "name"],
                additionalProperties: false,
            },
        },
    },
    required: ["translations"],
    additionalProperties: false,
};
/**
 * ترجمة دفعة منتجات في طلب واحد.
 * يُرجع فقط العناصر التي نجحت ترجمتها.
 */
async function translateBatch(items) {
    if (items.length === 0)
        return [];
    const client = await getClient();
    const payload = items.map((item) => ({
        id: item.id,
        name_en: item.nameEn,
        ...(item.descriptionEn && {
            // نقتطع الوصف — أوصاف CJ طويلة جداً وغالباً مكررة
            description_en: item.descriptionEn.slice(0, 600),
        }),
    }));
    // نستخدم مساحة beta لأن نسخة الـ SDK الحالية تُعرّف المخرجات المهيكلة هناك.
    // المخطّط يضمن رجوع JSON صالح بدل نص حر نحاول تحليله.
    const response = await client.beta.messages.create({
        model: "claude-opus-5",
        max_tokens: 16000,
        system: SYSTEM_PROMPT,
        output_config: { effort: "medium" },
        output_format: { type: "json_schema", schema: OUTPUT_SCHEMA },
        messages: [
            {
                role: "user",
                content: `ترجم هذه المنتجات إلى العربية:\n\n${JSON.stringify(payload, null, 2)}`,
            },
        ],
    });
    if (response.stop_reason === "refusal") {
        throw new Error("رفض النموذج ترجمة هذه الدفعة");
    }
    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
        throw new Error("لم تُرجع الترجمة أي نص");
    }
    let parsed;
    try {
        parsed = JSON.parse(textBlock.text);
    }
    catch (_a) {
        throw new Error("رد الترجمة ليس JSON صالحاً");
    }
    const results = parsed.translations || [];
    // نتحقق أن كل معرّف مُرجَع يخصّ فعلاً منتجاً في الدفعة
    const validIds = new Set(items.map((i) => i.id));
    return results.filter((r) => r.id && validIds.has(r.id) && r.name && r.name.trim().length > 0);
}
/** التحقق من صلاحية مفتاح Anthropic */
async function testConnection(apiKey) {
    try {
        const key = apiKey || (await getApiKey());
        const client = new sdk_1.default({ apiKey: key });
        await client.messages.create({
            model: "claude-opus-5",
            max_tokens: 16,
            messages: [{ role: "user", content: "قل: تم" }],
        });
        return { success: true, message: "تم الاتصال بنجاح بخدمة الترجمة الذكية" };
    }
    catch (error) {
        if (error instanceof sdk_1.default.AuthenticationError) {
            return { success: false, message: "مفتاح API غير صالح" };
        }
        if (error instanceof sdk_1.default.RateLimitError) {
            return { success: false, message: "تم تجاوز حد الطلبات، حاول لاحقاً" };
        }
        const msg = error instanceof Error ? error.message : "خطأ غير متوقع";
        return { success: false, message: msg };
    }
}
//# sourceMappingURL=translateClient.js.map