import Anthropic from "@anthropic-ai/sdk";
import * as admin from "firebase-admin";

/**
 * ترجمة أسماء ووصف منتجات CJ من الإنجليزية إلى العربية عبر Claude API.
 *
 * المنتجات المستوردة من CJ تأتي بأسماء إنجليزية فقط، ومتجرنا عربي بالكامل.
 * نترجم دفعة واحدة في طلب واحد (أوفر وأسرع من طلب لكل منتج).
 */

const SETTINGS_DOC = "settings/ai";

// أرخص موديل: ترجمة أسماء قصيرة لا تحتاج أكثر، وثمن الدفعة يكاد لا يُذكر
const TRANSLATE_MODEL = "claude-haiku-5-5";

// حجم الدفعة — أسماء المنتجات قصيرة، فدفعة ٢٥ تبقى ضمن حدود مريحة
export const TRANSLATE_BATCH_SIZE = 25;

let cachedClient: Anthropic | null = null;
let cachedKey = "";

/** مفتاح Anthropic من Firestore، أو من متغيّرات البيئة كبديل */
async function getApiKey(): Promise<string> {
  const snap = await admin.firestore().doc(SETTINGS_DOC).get();
  const key = snap.data()?.anthropicApiKey || process.env.ANTHROPIC_API_KEY;

  if (!key) {
    throw new Error(
      "مفتاح Anthropic غير مُعد. أضفه في لوحة التحكم → الإعدادات → الذكاء الاصطناعي."
    );
  }

  return key;
}

async function getClient(): Promise<Anthropic> {
  const key = await getApiKey();

  if (!cachedClient || cachedKey !== key) {
    cachedClient = new Anthropic({ apiKey: key });
    cachedKey = key;
  }

  return cachedClient;
}

export interface TranslateItem {
  id: string;
  nameEn: string;
  descriptionEn?: string;
}

export interface TranslatedItem {
  id: string;
  name: string;
  description?: string;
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
} as const;

/**
 * المخطّط يُرسَل في output_config.format (الشكل الحالي للمخرجات المهيكلة؛ output_format
 * القديم مُهمَل). أنواع الـ SDK المثبّتة لا تعرف format بعد، فيمرّ عبر متغيّر لا كائن حرفي.
 */
const OUTPUT_CONFIG = {
  effort: "medium" as const,
  format: { type: "json_schema" as const, schema: OUTPUT_SCHEMA },
};

/** نصّ JSON، ولو أحاطه النموذج بسياج ```json */
const parseJsonText = (text: string): unknown => {
  const t = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(t);
  return JSON.parse(fenced ? fenced[1] : t);
};

/**
 * ترجمة دفعة منتجات في طلب واحد.
 * يُرجع فقط العناصر التي نجحت ترجمتها.
 */
export async function translateBatch(
  items: TranslateItem[]
): Promise<TranslatedItem[]> {
  if (items.length === 0) return [];

  const client = await getClient();

  const payload = items.map((item) => ({
    id: item.id,
    name_en: item.nameEn,
    ...(item.descriptionEn && {
      // نقتطع الوصف — أوصاف CJ طويلة جداً وغالباً مكررة
      description_en: item.descriptionEn.slice(0, 600),
    }),
  }));

  // مساحة beta لأن output_config معرّف فيها في نسخة الـ SDK الحالية.
  // المخطّط يضمن رجوع JSON صالح بدل نص حر نحاول تحليله. التفكير يُحسب من
  // max_tokens، فيبقى الحدّ واسعاً.
  const response = await client.beta.messages.create({
    model: TRANSLATE_MODEL,
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    output_config: OUTPUT_CONFIG,
    messages: [
      {
        role: "user",
        content: `ترجم هذه المنتجات إلى العربية:\n\n${JSON.stringify(
          payload,
          null,
          2
        )}`,
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("رفض النموذج ترجمة هذه الدفعة");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("رد الترجمة انقطع لطوله — لم يُحفظ شيء من هذه الدفعة");
  }

  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("لم تُرجع الترجمة أي نص");
  }

  let parsed: { translations?: TranslatedItem[] };
  try {
    parsed = parseJsonText(textBlock.text) as { translations?: TranslatedItem[] };
  } catch {
    throw new Error("رد الترجمة ليس JSON صالحاً");
  }

  const results = Array.isArray(parsed?.translations) ? parsed.translations : [];

  // نتحقق أن كل معرّف مُرجَع يخصّ فعلاً منتجاً في الدفعة
  const validIds = new Set(items.map((i) => i.id));
  return results.filter(
    (r) =>
      r &&
      typeof r.id === "string" &&
      validIds.has(r.id) &&
      typeof r.name === "string" &&
      r.name.trim().length > 0
  );
}

/** التحقق من صلاحية مفتاح Anthropic */
export async function testConnection(
  apiKey?: string
): Promise<{ success: boolean; message: string }> {
  try {
    const key = apiKey || (await getApiKey());
    const client = new Anthropic({ apiKey: key });

    // بلا تفكير: الحدّ ١٦ رمزاً، والتفكير يُحسب منه
    await client.messages.create({
      model: TRANSLATE_MODEL,
      max_tokens: 16,
      thinking: { type: "disabled" },
      messages: [{ role: "user", content: "قل: تم" }],
    });

    return { success: true, message: "تم الاتصال بنجاح بخدمة الترجمة الذكية" };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return { success: false, message: "مفتاح API غير صالح" };
    }
    if (error instanceof Anthropic.RateLimitError) {
      return { success: false, message: "تم تجاوز حد الطلبات، حاول لاحقاً" };
    }
    const msg = error instanceof Error ? error.message : "خطأ غير متوقع";
    return { success: false, message: msg };
  }
}
