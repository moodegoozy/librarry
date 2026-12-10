/**
 * بوابة نيوليب — الجانب الخادمي.
 *
 * نفس النموذج الأمني المستخدم مع تاب: العميل لا ينشئ طلباً مدفوعاً أبداً.
 * بيانات الطلب تُحفظ في `pending_payments/{reference}` قبل التحويل للبوابة،
 * والطلب يُنشأ ويُعلّم مدفوعاً في `neoleapCallback` فقط بعد أن تؤكد البوابة
 * الدفع بردّ مشفّر بمفتاحنا.
 */
import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import {
  createPayment,
  parsePaymentResult,
  postToGateway,
  buildTrandataString,
  detectCipherMode,
  SAR_CURRENCY_CODE,
  DEFAULT_IV,
} from "./neoleapClient";
import type { CipherMode, NeoleapConfig } from "./neoleapClient";

const db = () => admin.firestore();

const SETTINGS_DOC = "settings/neoleap";
const STORE_URL = "https://jaboore.com";
const CALLBACK_BASE =
  "https://us-central1-jabouri-digital-library.cloudfunctions.net/neoleapCallback";

/**
 * نيوليب تحجب أي عنوان IP غير مُسجَّل لديها (متطلب ساما)، ودوال Firebase
 * تخرج بعناوين متغيّرة. لذلك تُمرَّر اتصالاتها عبر موصل VPC مرتبط بـ Cloud NAT
 * يحمل عنواناً ثابتاً مسجّلاً لدى نيوليب.
 *
 * الموصل **اختياري عمداً**: اسمه يُقرأ من `functions/.env`
 * (NEOLEAP_VPC_CONNECTOR)، وإذا كان فارغاً تُنشر الدوال بلا توجيه شبكي.
 * هذا هو الوضع الحالي: العنوان الثابت و Cloud NAT والموصل أُلغيت لتوفير
 * تكلفتها الشهرية قبل تأكيد تكامل نيوليب. قبل تشغيل نيوليب فعلياً يجب
 * إعادة إنشائها، وتسجيل العنوان عند نيوليب، ثم ضبط المتغيّر من جديد.
 */
const VPC_CONNECTOR = process.env.NEOLEAP_VPC_CONNECTOR || "";

const egressOptions: functions.RuntimeOptions = VPC_CONNECTOR
  ? {
      vpcConnector: VPC_CONNECTOR,
      // كل الخروج يمر عبر NAT ليظهر العنوان الثابت المسجّل لدى نيوليب
      vpcConnectorEgressSettings: "ALL_TRAFFIC",
    }
  : {};

async function requireAdmin(auth: { uid: string } | undefined): Promise<void> {
  if (!auth) {
    throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
  }
  const snap = await db().doc(`users/${auth.uid}`).get();
  if (snap.data()?.role !== "admin") {
    throw new functions.https.HttpsError(
      "permission-denied",
      "صلاحية الأدمن مطلوبة",
    );
  }
}

async function loadConfig(): Promise<NeoleapConfig & { enabled: boolean }> {
  const snap = await db().doc(SETTINGS_DOC).get();
  const data = snap.data() || {};

  const config = {
    tranportalId: String(data.tranportalId || process.env.NEOLEAP_TRANPORTAL_ID || ""),
    tranportalPassword: String(
      data.tranportalPassword || process.env.NEOLEAP_TRANPORTAL_PASSWORD || "",
    ),
    resourceKey: String(data.resourceKey || process.env.NEOLEAP_RESOURCE_KEY || ""),
    terminalId: String(data.terminalId || ""),
    merchantId: String(data.merchantId || ""),
    hostedUrl: String(
      data.hostedUrl || "https://securepayments.neoleap.com.sa/pg/payment/hosted.htm",
    ),
    tranportalUrl: String(
      data.tranportalUrl ||
        "https://securepayments.neoleap.com.sa/pg/payment/tranportal.htm",
    ),
    currencyCode: String(data.currencyCode || SAR_CURRENCY_CODE),
    cipherMode: (data.cipherMode || "aes-256-raw") as CipherMode,
    iv: String(data.iv || DEFAULT_IV),
    enabled: data.enabled === true,
  };

  if (!config.tranportalId || !config.tranportalPassword || !config.resourceKey) {
    throw new functions.https.HttpsError(
      "failed-precondition",
      "إعدادات نيوليب غير مكتملة. أدخلها من لوحة التحكم → الإعدادات.",
    );
  }

  return config;
}

/** يخفي المفاتيح قبل إرجاعها للوحة التحكم */
const mask = (value: string): string =>
  !value ? "" : `••••••••${value.slice(-4)}`;

// ==================== الإعدادات ====================

export const neoleapSaveSettings = functions.https.onCall(
  async (data, context) => {
    await requireAdmin(context.auth ?? undefined);

    const updates: Record<string, unknown> = {
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    // الحقول الحساسة تُحدَّث فقط إذا أُرسلت فعلاً (لا تُمسح بالحفظ)
    for (const field of [
      "tranportalId",
      "tranportalPassword",
      "resourceKey",
      "terminalId",
      "merchantId",
      "hostedUrl",
      "tranportalUrl",
      "currencyCode",
      "cipherMode",
      "iv",
    ]) {
      const value = data?.[field];
      if (typeof value === "string" && value.trim()) {
        updates[field] = value.trim();
      }
    }

    if (typeof data?.enabled === "boolean") updates.enabled = data.enabled;

    await db().doc(SETTINGS_DOC).set(updates, { merge: true });

    // صفحة الدفع تقرأ settings/store العام فقط، فننسخ حالة التفعيل إليه.
    // المفاتيح تبقى في settings/neoleap المحمي بصلاحية الأدمن.
    if (typeof data?.enabled === "boolean") {
      await db()
        .doc("settings/store")
        .set(
          { payments: { neoleapEnabled: data.enabled } },
          { merge: true },
        );
    }

    return { ok: true };
  },
);

export const neoleapGetSettings = functions.https.onCall(
  async (_data, context) => {
    await requireAdmin(context.auth ?? undefined);

    const snap = await db().doc(SETTINGS_DOC).get();
    const data = snap.data() || {};

    return {
      tranportalId: data.tranportalId || "",
      tranportalPassword: mask(String(data.tranportalPassword || "")),
      resourceKey: mask(String(data.resourceKey || "")),
      terminalId: data.terminalId || "",
      merchantId: data.merchantId || "",
      hostedUrl:
        data.hostedUrl ||
        "https://securepayments.neoleap.com.sa/pg/payment/hosted.htm",
      tranportalUrl:
        data.tranportalUrl ||
        "https://securepayments.neoleap.com.sa/pg/payment/tranportal.htm",
      currencyCode: data.currencyCode || SAR_CURRENCY_CODE,
      cipherMode: data.cipherMode || "aes-256-raw",
      iv: data.iv || DEFAULT_IV,
      enabled: data.enabled === true,
      configured: !!(data.tranportalId && data.tranportalPassword && data.resourceKey),
      /** عنوان الرد الذي يجب تسجيله لدى نيوليب */
      callbackUrl: CALLBACK_BASE,
    };
  },
);

/**
 * اختبار الاتصال: يميّز بين حجب الشبكة (الـ IP غير مُفعَّل لدى نيوليب)
 * وبين خطأ في البيانات — وهذا الفرق هو أهم ما يحتاجه التاجر أثناء الإعداد.
 */
export const neoleapTestConnection = functions.runWith(egressOptions).https.onCall(
  async (_data, context) => {
    await requireAdmin(context.auth ?? undefined);

    const config = await loadConfig();

    try {
      const probe = buildTrandataString({
        id: config.tranportalId,
        password: config.tranportalPassword,
        action: "8", // استعلام
        currencyCode: config.currencyCode,
        trackId: `probe-${Date.now()}`,
      });

      const raw = await postToGateway(config.tranportalUrl, config, probe);

      return {
        ok: true,
        reachable: true,
        message: "وصلنا لخادم نيوليب واستلمنا رداً.",
        response: raw.slice(0, 300),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const networkBlocked =
        /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|network|timeout/i.test(
          message,
        );

      return {
        ok: false,
        reachable: !networkBlocked,
        message: networkBlocked
          ? "تعذّر الوصول لخادم نيوليب — غالباً عنوان IP غير مُفعَّل لديهم بعد."
          : `الخادم ردّ لكن بخطأ: ${message}`,
        error: message.slice(0, 300),
      };
    }
  },
);

// ==================== بدء الدفع ====================

export const neoleapCreatePayment = functions.runWith(egressOptions).https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول لإتمام الدفع",
      );
    }

    const config = await loadConfig();

    if (!config.enabled) {
      throw new functions.https.HttpsError(
        "failed-precondition",
        "الدفع عبر نيوليب غير مفعّل حالياً",
      );
    }

    const amount = Number(data?.amount);
    const orderReference = String(data?.orderReference || "").trim();

    if (!isFinite(amount) || amount <= 0) {
      throw new functions.https.HttpsError("invalid-argument", "مبلغ غير صالح");
    }
    if (!orderReference) {
      throw new functions.https.HttpsError("invalid-argument", "مرجع الطلب مطلوب");
    }

    // بيانات الطلب تُحفظ هنا، ولا يُنشأ الطلب إلا بعد تأكيد الدفع
    await db().doc(`pending_payments/${orderReference}`).set({
      orderData: data?.orderData || {},
      userId: context.auth.uid,
      amount,
      gateway: "neoleap",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    try {
      const result = await createPayment(config, {
        amount,
        orderReference,
        responseUrl: `${CALLBACK_BASE}?ref=${encodeURIComponent(orderReference)}`,
        errorUrl: `${CALLBACK_BASE}?ref=${encodeURIComponent(orderReference)}&failed=1`,
        customerName: String(data?.customerName || ""),
        customerEmail: String(data?.customerEmail || ""),
        description: String(data?.description || "طلب من متجر جبوري"),
      });

      await db().doc(`pending_payments/${orderReference}`).set(
        { paymentId: result.paymentId },
        { merge: true },
      );

      return {
        ok: true,
        paymentId: result.paymentId,
        redirectUrl: result.redirectUrl,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`neoleapCreatePayment فشل للطلب ${orderReference}:`, message);

      throw new functions.https.HttpsError(
        "internal",
        /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH/i.test(message)
          ? "تعذّر الاتصال ببوابة الدفع. حاول لاحقاً أو اختر وسيلة دفع أخرى."
          : "تعذّر بدء عملية الدفع. حاول مرة أخرى.",
      );
    }
  },
);

/**
 * إنشاء/تعليم الطلب مدفوعاً — idempotent، ومعرّف الطلب هو المرجع نفسه
 * فلا تتكرر الطلبات لو وصل الرد مرتين.
 */
async function ensureNeoleapOrderPaid(
  reference: string,
  payment: { paymentId?: string; transactionId?: string; authCode?: string },
): Promise<void> {
  const orderRef = db().doc(`orders/${reference}`);
  const existing = await orderRef.get();

  if (existing.exists) {
    if (existing.data()?.paymentStatus !== "paid") {
      await orderRef.update({
        paymentStatus: "paid",
        neoleapPaymentId: payment.paymentId || null,
        neoleapTransactionId: payment.transactionId || null,
        paidAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    return;
  }

  const pendingSnap = await db().doc(`pending_payments/${reference}`).get();
  const pending = pendingSnap.data();

  if (!pending?.orderData) {
    console.warn(`ensureNeoleapOrderPaid: لا توجد بيانات طلب معلّق لـ ${reference}`);
    return;
  }

  await orderRef.set({
    ...pending.orderData,
    userId: pending.userId,
    paymentMethod: "neoleap",
    paymentStatus: "paid",
    neoleapPaymentId: payment.paymentId || null,
    neoleapTransactionId: payment.transactionId || null,
    neoleapAuthCode: payment.authCode || null,
    paidAt: admin.firestore.FieldValue.serverTimestamp(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await db().doc(`pending_payments/${reference}`).delete().catch(() => undefined);
}

/**
 * عنوان الرد (responseURL/errorURL). نيوليب ترسل النتيجة مشفّرة بمفتاحنا،
 * فنفكّها هنا ولا نثق بأي قيمة ظاهرة في الرابط، ثم نحوّل العميل لصفحة النتيجة.
 */
export const neoleapCallback = functions.https.onRequest(async (req, res) => {
  const bodyData = (req.body || {}) as Record<string, string>;
  const queryData = req.query as Record<string, string>;

  const reference = String(
    bodyData.ref || queryData.ref || bodyData.trackId || "",
  ).trim();
  const encrypted = String(bodyData.trandata || queryData.trandata || "").trim();

  const redirect = (status: "success" | "failed", extra = "") => {
    res.redirect(
      303,
      `${STORE_URL}/checkout?neoleap=${status}&ref=${encodeURIComponent(reference)}${extra}`,
    );
  };

  try {
    if (!encrypted) {
      console.warn(`neoleapCallback: رد بلا trandata للمرجع ${reference}`);
      redirect("failed");
      return;
    }

    const config = await loadConfig();
    const result = parsePaymentResult(encrypted, config);

    // المرجع من داخل الرد المشفّر أوثق من معامل الرابط
    const trustedReference = result.trackId || reference;

    if (result.success && trustedReference) {
      await ensureNeoleapOrderPaid(trustedReference, {
        paymentId: result.paymentId,
        transactionId: result.transactionId,
        authCode: result.authCode,
      });

      console.log(
        `نيوليب: نجح الدفع للطلب ${trustedReference} (${result.result})`,
      );
      redirect("success");
      return;
    }

    console.warn(
      `نيوليب: فشل الدفع للطلب ${trustedReference} — ${result.result || "?"} ${result.error || ""}`,
    );
    redirect("failed");
  } catch (error) {
    console.error(`neoleapCallback خطأ للمرجع ${reference}:`, error);
    redirect("failed");
  }
});

/**
 * أداة تشخيص لمرة واحدة: تحدد وضع التشفير الصحيح من رد مشفّر حقيقي،
 * وتحفظه في الإعدادات. تُستخدم بعد أول عملية اختبار حين يصل دليل الربط.
 */
export const neoleapDetectCipher = functions.https.onCall(
  async (data, context) => {
    await requireAdmin(context.auth ?? undefined);

    const sample = String(data?.encryptedSample || "").trim();
    if (!sample) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "أرسل نص trandata المشفّر من رد البوابة",
      );
    }

    const snap = await db().doc(SETTINGS_DOC).get();
    const resourceKey = String(snap.data()?.resourceKey || "");
    const iv = String(snap.data()?.iv || DEFAULT_IV);

    if (!resourceKey) {
      throw new functions.https.HttpsError(
        "failed-precondition",
        "مفتاح الحساب غير محفوظ في الإعدادات",
      );
    }

    const mode = detectCipherMode(sample, resourceKey, iv);

    if (!mode) {
      return { ok: false, message: "لم ينجح أي وضع تشفير مع هذا النص" };
    }

    await db().doc(SETTINGS_DOC).set({ cipherMode: mode }, { merge: true });

    return { ok: true, cipherMode: mode, message: `الوضع الصحيح: ${mode}` };
  },
);
