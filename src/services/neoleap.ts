/**
 * عميل بوابة نيوليب (NeoLeap).
 *
 * المتصفح لا يلمس مفاتيح البوابة إطلاقاً: كل شيء يمر عبر Cloud Functions،
 * والطلب نفسه لا يُنشأ إلا بعد تأكيد الدفع في الخادم.
 */
import { getFunctions, httpsCallable } from "firebase/functions";
import app from "../config/firebase";

const functions = getFunctions(app);

export interface NeoleapSettings {
  tranportalId: string;
  tranportalPassword: string;
  resourceKey: string;
  terminalId: string;
  merchantId: string;
  hostedUrl: string;
  tranportalUrl: string;
  currencyCode: string;
  cipherMode: string;
  iv: string;
  enabled: boolean;
  configured: boolean;
  /** العنوان الذي يجب تسجيله لدى نيوليب لاستقبال نتيجة الدفع */
  callbackUrl: string;
}

export const getNeoleapSettings = async (): Promise<NeoleapSettings> => {
  const fn = httpsCallable(functions, "neoleapGetSettings");
  const result = await fn({});
  return result.data as NeoleapSettings;
};

export const saveNeoleapSettings = async (
  settings: Partial<NeoleapSettings>,
): Promise<void> => {
  const fn = httpsCallable(functions, "neoleapSaveSettings");
  await fn(settings);
};

export interface NeoleapTestResult {
  ok: boolean;
  reachable: boolean;
  message: string;
  response?: string;
  error?: string;
}

export const testNeoleapConnection = async (): Promise<NeoleapTestResult> => {
  const fn = httpsCallable(functions, "neoleapTestConnection");
  const result = await fn({});
  return result.data as NeoleapTestResult;
};

export interface CreateNeoleapPaymentInput {
  amount: number;
  orderReference: string;
  orderData: Record<string, unknown>;
  customerName?: string;
  customerEmail?: string;
  description?: string;
}

/** يبدأ الدفع ويعيد رابط صفحة البوابة لتحويل العميل إليه */
export const createNeoleapPayment = async (
  input: CreateNeoleapPaymentInput,
): Promise<{ paymentId: string; redirectUrl: string }> => {
  const fn = httpsCallable(functions, "neoleapCreatePayment");
  const result = await fn(input);
  return result.data as { paymentId: string; redirectUrl: string };
};
