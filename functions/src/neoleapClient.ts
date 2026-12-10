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
import * as crypto from "crypto";
import fetch from "node-fetch";

/** IV الثابت المستخدم في تطبيقات Tranportal */
export const DEFAULT_IV = "PGKEYENCDECIVSPC";

/** ريال سعودي حسب ISO 4217 */
export const SAR_CURRENCY_CODE = "682";

export type CipherMode = "aes-256-raw" | "aes-128-raw" | "aes-128-hex";

export interface NeoleapConfig {
  tranportalId: string;
  tranportalPassword: string;
  resourceKey: string;
  terminalId?: string;
  merchantId?: string;
  /** نقطة الدفع المستضافة (hosted.htm) */
  hostedUrl: string;
  /** نقطة العمليات المساندة: الاستعلام والاسترجاع (tranportal.htm) */
  tranportalUrl: string;
  currencyCode?: string;
  cipherMode?: CipherMode;
  iv?: string;
}

/** يحضّر مفتاح AES حسب الوضع المختار */
function buildKey(resourceKey: string, mode: CipherMode): Buffer {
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

function algorithmFor(mode: CipherMode): string {
  return mode === "aes-256-raw" ? "aes-256-cbc" : "aes-128-cbc";
}

export function encryptTrandata(
  plain: string,
  resourceKey: string,
  mode: CipherMode = "aes-256-raw",
  iv: string = DEFAULT_IV,
): string {
  const cipher = crypto.createCipheriv(
    algorithmFor(mode),
    buildKey(resourceKey, mode),
    Buffer.from(iv, "utf8"),
  );
  return Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]).toString(
    "hex",
  );
}

export function decryptTrandata(
  encrypted: string,
  resourceKey: string,
  mode: CipherMode = "aes-256-raw",
  iv: string = DEFAULT_IV,
): string {
  const decipher = crypto.createDecipheriv(
    algorithmFor(mode),
    buildKey(resourceKey, mode),
    Buffer.from(iv, "utf8"),
  );
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

/** يبني سلسلة البارامترات بترميز URL كما تتوقعها البوابة */
export function buildTrandataString(
  params: Record<string, string | number | undefined>,
): string {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join("&");
}

/** يفك سلسلة البارامترات الراجعة إلى كائن */
export function parseTrandataString(text: string): Record<string, string> {
  const result: Record<string, string> = {};

  for (const pair of text.split("&")) {
    const index = pair.indexOf("=");
    if (index === -1) continue;
    const key = pair.slice(0, index).trim();
    const value = pair.slice(index + 1);
    if (key) result[key] = decodeURIComponent(value.replace(/\+/g, " "));
  }

  return result;
}

export interface PaymentInitResult {
  paymentId: string;
  paymentUrl: string;
  /** الرابط الكامل الذي يُحوَّل إليه العميل */
  redirectUrl: string;
  raw: string;
}

/**
 * رد البوابة على طلب بدء الدفع يأتي بصيغة `paymentId:paymentURL`.
 * أي صيغة أخرى تعني خطأ (رمز خطأ أو رسالة نصية) فنرفعه كما هو.
 */
export function parsePaymentInitResponse(raw: string): PaymentInitResult {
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
export async function postToGateway(
  url: string,
  config: NeoleapConfig,
  trandataPlain: string,
): Promise<string> {
  const mode = config.cipherMode || "aes-256-raw";
  const trandata = encryptTrandata(
    trandataPlain,
    config.resourceKey,
    mode,
    config.iv || DEFAULT_IV,
  );

  const body = new URLSearchParams({
    trandata,
    tranportalId: config.tranportalId,
    responseURL: "",
    errorURL: "",
  });
  // responseURL/errorURL تُرسل داخل trandata أيضاً؛ نتركها فارغة هنا
  body.delete("responseURL");
  body.delete("errorURL");

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    // البوابة بطيئة أحياناً، والمهلة القصيرة تُفشل عمليات سليمة
    timeout: 30000,
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error(
      `بوابة نيوليب ردّت ${response.status}: ${text.slice(0, 300)}`,
    );
  }

  return text;
}

export interface CreatePaymentInput {
  amount: number;
  orderReference: string;
  responseUrl: string;
  errorUrl: string;
  customerEmail?: string;
  customerName?: string;
  /** يظهر في لوحة التاجر لتسهيل المطابقة */
  description?: string;
}

/**
 * بدء عملية دفع: يبني البارامترات، يشفّرها، يرسلها، ويعيد رابط التحويل.
 * `action=1` تعني Purchase (خصم مباشر) في بروتوكول Tranportal.
 */
export async function createPayment(
  config: NeoleapConfig,
  input: CreatePaymentInput,
): Promise<PaymentInitResult> {
  const trandataPlain = buildTrandataString({
    id: config.tranportalId,
    password: config.tranportalPassword,
    action: "1",
    currencyCode: config.currencyCode || SAR_CURRENCY_CODE,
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

export interface PaymentResult {
  success: boolean;
  paymentId?: string;
  trackId?: string;
  transactionId?: string;
  authCode?: string;
  amount?: string;
  result?: string;
  error?: string;
  fields: Record<string, string>;
}

/** النتائج التي تعني نجاح العملية في Tranportal */
const SUCCESS_RESULTS = ["CAPTURED", "APPROVED", "SUCCESS", "SUCCESSFUL"];

/** يفك تشفير رد البوابة ويحدد هل نجحت العملية */
export function parsePaymentResult(
  encryptedTrandata: string,
  config: NeoleapConfig,
): PaymentResult {
  const mode = config.cipherMode || "aes-256-raw";
  const decrypted = decryptTrandata(
    encryptedTrandata,
    config.resourceKey,
    mode,
    config.iv || DEFAULT_IV,
  );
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
export function detectCipherMode(
  encryptedSample: string,
  resourceKey: string,
  iv: string = DEFAULT_IV,
): CipherMode | null {
  const modes: CipherMode[] = ["aes-256-raw", "aes-128-hex", "aes-128-raw"];

  for (const mode of modes) {
    try {
      const text = decryptTrandata(encryptedSample, resourceKey, mode, iv);
      // النص السليم يحوي أزواج key=value قابلة للقراءة
      if (/^[\x20-\x7E&=%.\-_:/]+$/.test(text) && text.includes("=")) {
        return mode;
      }
    } catch {
      // وضع خاطئ — نجرّب التالي
    }
  }

  return null;
}
