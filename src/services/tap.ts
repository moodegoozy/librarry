/**
 * Tap Payments Service
 * خدمة التكامل مع تاب - الفرونت إند
 * الدفع يتم عبر نموذج مُضمّن مباشرة في صفحة الدفع (Card SDK + زر آبل باي) —
 * بدون تحويل لموقع تاب، إلا لتحقق 3D Secure القصير عند الحاجة.
 */

import { getFunctions, httpsCallable } from "firebase/functions";

const functions = getFunctions();

/**
 * بيانات العميل
 */
interface TapCustomer {
  name: string;
  email: string;
  phone: string;
}

/**
 * طلب إنشاء عملية دفع
 */
interface CreateTapChargeRequest {
  amount: string;
  currency?: string;
  description?: string;
  customer: TapCustomer;
  order_reference_id: string;
  redirect_url: string;
  source_id?: string;
  // بيانات الطلب الكاملة — تُخزَّن في الخادم ويُنشأ منها الطلب عند تأكيد الدفع فعلياً
  orderData?: Record<string, unknown>;
}

/**
 * نتيجة إنشاء عملية الدفع
 */
interface TapChargeResult {
  id?: string;
  status?: string;
  redirect_url?: string | null;
}

/**
 * نتيجة حالة الدفع
 */
interface TapChargeStatus {
  id?: string;
  status?: string;
  amount?: number;
  currency?: string;
  order_reference_id?: string | null;
  payment_method?: string | null;
}

/**
 * إنشاء عملية دفع تاب بتوكن البطاقة/آبل باي — تُرجع الحالة مباشرة عند
 * الاكتمال الفوري، أو رابط تحقق قصير (3D Secure) عند الحاجة له فقط
 */
export async function createTapCharge(
  request: CreateTapChargeRequest
): Promise<TapChargeResult> {
  const createCharge = httpsCallable<CreateTapChargeRequest, TapChargeResult>(
    functions,
    "tapCreateCharge"
  );
  const result = await createCharge(request);
  return result.data;
}

/**
 * التحقق من حالة الدفع وتأكيده — الخادم يُنشئ/يُعلّم الطلب مدفوعاً عند CAPTURED
 */
export async function getTapChargeStatus(
  chargeId: string,
  orderReferenceId?: string
): Promise<TapChargeStatus> {
  const getStatus = httpsCallable<
    { chargeId: string; order_reference_id?: string },
    TapChargeStatus
  >(functions, "tapGetChargeStatus");
  const result = await getStatus({
    chargeId,
    order_reference_id: orderReferenceId,
  });
  return result.data;
}

/**
 * حفظ إعدادات تاب (للأدمن)
 */
export async function saveTapSettings(
  secretKey: string,
  publicKey: string,
  merchantId?: string
): Promise<{ success: boolean; message: string }> {
  const saveSettings = httpsCallable(functions, "tapSaveSettings");
  const result = await saveSettings({ secretKey, publicKey, merchantId });
  return result.data as { success: boolean; message: string };
}

/**
 * الإعدادات المحفوظة كما يعيدها الخادم (السر مُقنّع)
 */
export interface TapSavedSettings {
  exists: boolean;
  publicKey: string;
  merchantId?: string;
  hasSecretKey: boolean;
  secretKeyMasked: string;
  isLive?: boolean;
  updatedAt?: string | null;
}

/**
 * المفتاح العام + معرّف التاجر — لصفحة الدفع فقط (بدون صلاحية أدمن)
 * يُستخدم لتحميل نموذج البطاقة المُضمّن (Card SDK) وزر آبل باي
 */
export interface TapPublicConfig {
  publicKey: string;
  merchantId: string;
}

export async function getTapPublicKey(): Promise<TapPublicConfig> {
  const getPublicKey = httpsCallable<void, TapPublicConfig>(
    functions,
    "tapGetPublicKey"
  );
  const result = await getPublicKey();
  return result.data;
}

/**
 * جلب إعدادات تاب المحفوظة (للأدمن) — لتعبئة النموذج عند فتح الصفحة
 */
export async function getTapSettings(): Promise<TapSavedSettings> {
  const getSettings = httpsCallable<void, TapSavedSettings>(
    functions,
    "tapGetSettings"
  );
  const result = await getSettings();
  return result.data;
}

/**
 * اختبار الاتصال بتاب (للأدمن)
 */
export async function testTapConnection(
  secretKey: string,
  publicKey: string
): Promise<{ success: boolean; message: string }> {
  const testConnection = httpsCallable(functions, "tapTestConnection");
  const result = await testConnection({ secretKey, publicKey });
  return result.data as { success: boolean; message: string };
}
