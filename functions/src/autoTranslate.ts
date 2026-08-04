import fetch from "node-fetch";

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

/**
 * الخدمة المجانية تحظر الطلبات المتلاحقة (HTTP 429). إرسال عشرة طلبات
 * في ثانية — كما كان يحدث — يوقف الترجمة بالكامل، فنُباعد بينها.
 */
const MIN_INTERVAL_MS = 1200;
const MAX_RETRIES = 3;

let lastCallAt = 0;
let queue: Promise<unknown> = Promise.resolve();

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** يُسلسل الطلبات ويضمن فاصلاً زمنياً بينها */
function schedule<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastCallAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastCallAt = Date.now();
    return task();
  });
  queue = run.catch(() => undefined);
  return run;
}

/** تُرفع عند نفاد الحصة اليومية ليتوقف الاستدعاء بدل إهدار الوقت */
export class TranslationQuotaError extends Error {
  constructor() {
    super("تم تجاوز حد خدمة الترجمة المجانية. حاول لاحقاً.");
    this.name = "TranslationQuotaError";
  }
}

/** هل النص إنجليزي أصلاً؟ لا نترجم ما هو عربي بالفعل */
export function looksEnglish(text: string): boolean {
  if (!text) return false;
  // وجود أي حرف عربي يعني أنه مترجم مسبقاً
  if (/[؀-ۿ]/.test(text)) return false;
  // نطلب حرفين لاتينيين على الأقل حتى لا نترجم أرقاماً أو رموزاً
  return /[A-Za-z]{2,}/.test(text);
}

/**
 * ترجمة نص واحد. تُرجع null عند الفشل — لا نُفشل العملية الأصلية
 * بسبب خدمة ترجمة خارجية.
 */
export async function translateToArabic(
  text: string
): Promise<string | null> {
  const clean = (text || "").trim();
  if (!clean || !looksEnglish(clean)) return null;

  const source = clean.slice(0, MAX_CHARS);
  const url = `${ENDPOINT}?q=${encodeURIComponent(source)}&langpair=en|ar`;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await schedule(() =>
        fetch(url, { timeout: 15000 } as never)
      );

      // تجاوز الحد — ننتظر تصاعدياً ونعيد المحاولة بدل الاستسلام
      if (res.status === 429) {
        if (attempt < MAX_RETRIES) {
          const backoff = 2 ** attempt * 2000;
          console.warn(
            `Auto-translate: تجاوز الحد — إعادة المحاولة بعد ${backoff}ms`
          );
          await sleep(backoff);
          continue;
        }
        console.warn("Auto-translate: تجاوز الحد بعد كل المحاولات");
        throw new TranslationQuotaError();
      }

      if (!res.ok) {
        console.warn(`Auto-translate: HTTP ${res.status}`);
        return null;
      }

      const data = (await res.json()) as {
        responseStatus?: number;
        responseData?: { translatedText?: string; match?: number };
        quotaFinished?: boolean;
      };

      if (data.quotaFinished) {
        console.warn("Auto-translate: انتهت الحصة المجانية اليوم");
        throw new TranslationQuotaError();
      }

      const out = (data.responseData?.translatedText || "").trim();

      // الخدمة تُعيد النص كما هو أو رسالة خطأ عند التعذّر
      if (!out || out.toUpperCase().includes("INVALID") || out === source) {
        return null;
      }

      // نرفض ناتجاً بلا حرف عربي — يعني أن الترجمة لم تحدث فعلاً
      if (!/[؀-ۿ]/.test(out)) return null;

      return out;
    } catch (error) {
      if (error instanceof TranslationQuotaError) throw error;
      console.warn(
        "Auto-translate failed:",
        error instanceof Error ? error.message : error
      );
      return null;
    }
  }

  return null;
}

/** يزيل وسوم HTML — أوصاف المورّدين تأتي بها غالباً */
export function stripHtml(html: string): string {
  return (html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * تقسيم نص طويل إلى مقاطع تحت حد الخدمة، مع الحفاظ على حدود الجمل
 * حتى لا تُقطع الجملة في منتصفها فتسوء الترجمة.
 */
function chunkText(text: string, max = MAX_CHARS): string[] {
  const chunks: string[] = [];
  // نقسّم على نهايات الجمل والأسطر أولاً
  const parts = text.split(/(?<=[.!?؟।\n])\s+/);

  let current = "";
  for (const part of parts) {
    if (part.length > max) {
      // جملة أطول من الحد — نقسّمها على الفواصل ثم قسراً عند الضرورة
      if (current) {
        chunks.push(current.trim());
        current = "";
      }
      let rest = part;
      while (rest.length > max) {
        const cut = rest.lastIndexOf(",", max) > 0 ? rest.lastIndexOf(",", max) + 1 : max;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut);
      }
      current = rest;
      continue;
    }

    if ((current + " " + part).trim().length > max) {
      chunks.push(current.trim());
      current = part;
    } else {
      current = current ? `${current} ${part}` : part;
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks.filter(Boolean);
}

/**
 * ترجمة نص طويل (وصف منتج) عبر تقسيمه إلى مقاطع.
 *
 * نحدّ عدد المقاطع حتى لا نستنزف الحصة المجانية على وصف واحد؛ ما زاد
 * يُقتطع. إن فشل أي مقطع نُبقي أصله الإنجليزي بدل فقدان المحتوى.
 */
export async function translateLongToArabic(
  text: string,
  maxChunks = 6
): Promise<string | null> {
  const plain = stripHtml(text);
  if (!plain || !looksEnglish(plain)) return null;

  const chunks = chunkText(plain).slice(0, maxChunks);
  if (chunks.length === 0) return null;

  const out: string[] = [];
  let anyTranslated = false;

  for (const chunk of chunks) {
    const translated = await translateToArabic(chunk);
    if (translated) {
      out.push(translated);
      anyTranslated = true;
    } else {
      out.push(chunk);
    }
  }

  return anyTranslated ? out.join(" ") : null;
}
