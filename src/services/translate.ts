import { getFunctions, httpsCallable } from "firebase/functions";

const functions = getFunctions();

/**
 * الترجمة الذكية لأسماء المنتجات المستوردة (إنجليزي → عربي) عبر Claude.
 */

export interface TranslateResult {
  translated: number;
  failed: number;
  total?: number;
  message?: string;
  errors?: string[];
}

export interface TranslateSettings {
  hasApiKey: boolean;
  apiKeyMasked: string;
  pendingCount: number;
}

/**
 * ترجمة المنتجات المعلَّمة بحاجة لترجمة، أو معرّفات محدّدة.
 */
export async function translateProducts(params?: {
  productIds?: string[];
  limit?: number;
}): Promise<TranslateResult> {
  const fn = httpsCallable<typeof params, TranslateResult>(
    functions,
    "translateProducts",
  );
  const result = await fn(params || {});
  return result.data;
}

/** جلب حالة الترجمة (هل المفتاح محفوظ + كم منتج ينتظر) */
export async function getTranslateSettings(): Promise<TranslateSettings> {
  const fn = httpsCallable<void, TranslateSettings>(
    functions,
    "translateGetSettings",
  );
  const result = await fn();
  return result.data;
}

/** حفظ مفتاح Anthropic (اتركه فارغاً للإبقاء على المحفوظ) */
export async function saveTranslateSettings(
  apiKey: string,
): Promise<{ success: boolean; message: string }> {
  const fn = httpsCallable(functions, "translateSaveSettings");
  const result = await fn({ apiKey });
  return result.data as { success: boolean; message: string };
}

/** اختبار صلاحية المفتاح */
export async function testTranslateConnection(
  apiKey?: string,
): Promise<{ success: boolean; message: string }> {
  const fn = httpsCallable(functions, "translateTestConnection");
  const result = await fn({ apiKey });
  return result.data as { success: boolean; message: string };
}

/**
 * ترجمة أسماء المنتجات مجاناً (بلا مفتاح API).
 * مرّر معرّفات لترجمة المحدّد، أو اتركها فارغة لترجمة الكل.
 */
export interface FreeTranslateResult {
  total: number;
  translated: number;
  skipped: number;
  failed: number;
  descriptionsTranslated: number;
  /** نفدت الحصة المجانية — توقّفت الترجمة قبل إتمام الكل */
  quotaHit?: boolean;
}

export async function translateNamesFree(params?: {
  productIds?: string[];
  limit?: number;
  /** ترجمة الوصف أيضاً (افتراضياً مفعّل) */
  withDescription?: boolean;
}): Promise<FreeTranslateResult> {
  const fn = httpsCallable<typeof params, FreeTranslateResult>(
    functions,
    "translateProductNamesFree",
  );
  const result = await fn(params || {});
  return result.data;
}
