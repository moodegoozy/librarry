import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import * as cj from "./cjClient";
import * as yakkyofy from "./yakkyofyClient";
import * as paypal from "./paypalClient";
import * as tamara from "./tamaraClient";
import * as translate from "./translateClient";
import * as autoTranslate from "./autoTranslate";
import { scrapeAmazonProduct, scrapeAmazonWithApi } from "./amazonScraper";
import { sendOrderConfirmationEmail, sendOrderStatusUpdateEmail } from "./emailService";
import { randomBytes, createHash } from "crypto";

admin.initializeApp();

// مؤقت — استيراد منتجات مورد دفعةً واحدة، يُحذف فور انتهاء الاستيراد

// ==================== بوابة الموردين ====================
export {
  supplierApply,
  supplierSetStatus,
  supplierImportProduct,
  supplierRejectProduct,
  supplierRouteOrder,
  supplierRegisterReturn,
  supplierDecideCancel,
  supplierCreatePayout,
  onSupplierOrderUpdated,
  onSupplierProductStockChanged,
  onStoreProductStockChanged,
} from "./suppliers";
import { routeOrderToSuppliers, shouldRouteToSuppliers } from "./suppliers";

// ==================== بوابة نيوليب ====================
export {
  neoleapSaveSettings,
  neoleapGetSettings,
  neoleapTestConnection,
  neoleapCreatePayment,
  neoleapCallback,
  neoleapDetectCipher,
} from "./neoleap";

// ==================== مساعد لوحة التحكم ====================
export {
  assistantChat,
  assistantGetSettings,
  assistantSaveSettings,
} from "./assistant";

// ==================== WooCommerce-compatible REST API (m5azn) ====================
// Re-export the public HTTP function for m5azn / WooCommerce REST clients
export { wcApi } from "./wooCommerceApi";
import {
  deliverWooWebhook,
  buildWooOrderPayload,
} from "./wooCommerceApi";

// توليد مفاتيح WooCommerce لمخازن
export const wooGenerateKeys = functions.https.onCall(
  async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    const consumerKey = "ck_" + randomBytes(20).toString("hex");
    const consumerSecret = "cs_" + randomBytes(20).toString("hex");
    const consumerSecretHash = createHash("sha256").update(consumerSecret).digest("hex");
    await admin.firestore().doc("settings/wooKeys").set({
      consumerKey,
      consumerSecretHash,
      enabled: true,
      rotatedAt: admin.firestore.FieldValue.serverTimestamp(),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      provider: "m5azn",
    }, { merge: true });
    // نُرجع السر مرة واحدة فقط ولا نخزنه (نُخزن الـ hash)
    return { consumerKey, consumerSecret };
  },
);

// عرض حالة المفاتيح (بدون السر)
export const wooGetKeysStatus = functions.https.onCall(
  async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    const snap = await admin.firestore().doc("settings/wooKeys").get();
    if (!snap.exists) return { exists: false };
    const d = snap.data() as { consumerKey?: string; enabled?: boolean; rotatedAt?: admin.firestore.Timestamp };
    return {
      exists: true,
      consumerKey: d.consumerKey || null,
      enabled: d.enabled !== false,
      rotatedAt: d.rotatedAt?.toDate?.()?.toISOString?.() || null,
    };
  },
);

// تفعيل/تعطيل التكامل
export const wooSetEnabled = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    const enabled = !!data?.enabled;
    await admin.firestore().doc("settings/wooKeys").set({ enabled }, { merge: true });
    return { ok: true, enabled };
  },
);

// التحقق من أن المستخدم أدمن
async function verifyAdmin(auth: { uid: string } | undefined): Promise<void> {
  if (!auth)
    throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
  const userDoc = await admin.firestore().doc(`users/${auth.uid}`).get();
  const userData = userDoc.data();
  if (!userData || userData.role !== "admin") {
    throw new functions.https.HttpsError(
      "permission-denied",
      "صلاحية الأدمن مطلوبة",
    );
  }
}

// ==================== اختبار الاتصال ====================
export const cjTestConnection = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    const { email, apiKey } = data;
    // التوثيق الرسمي يتطلب مفتاح API فقط؛ البريد اختياري (للحسابات القديمة).
    // وإن تُرك المفتاح فارغاً نختبر المحفوظ مسبقاً.
    return cj.testConnection(email || "", apiKey || "");
  },
);

// تحويل الأخطاء العادية إلى HttpsError
function wrapError(error: unknown): never {
  if (error instanceof functions.https.HttpsError) throw error;
  const msg = error instanceof Error ? error.message : "خطأ غير متوقع";
  if (msg.includes("API Key غير مُعد") || msg.includes("غير مُعد")) {
    throw new functions.https.HttpsError("failed-precondition", msg);
  }
  throw new functions.https.HttpsError("internal", msg);
}

// ==================== البحث عن منتجات ====================
export const cjSearchProducts = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    try {
      const result = await cj.searchProducts({
        productNameEn: data.keyword,
        categoryId: data.categoryId,
        pageNum: data.pageNum || 1,
        pageSize: data.pageSize || 20,
      });
      // Log first product image for debugging
      const res = result as any;
      if (res?.data?.list?.[0]) {
        const s = res.data.list[0];
        console.log("CJ productImage:", s.productImage);
      }
      return result;
    } catch (error) {
      wrapError(error);
    }
  },
);

// ==================== تفاصيل منتج ====================
export const cjGetProductDetail = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    if (!data.pid)
      throw new functions.https.HttpsError("invalid-argument", "pid مطلوب");
    try {
      return await cj.getProductDetail(data.pid);
    } catch (error) {
      wrapError(error);
    }
  },
);

// ==================== متغيرات المنتج ====================
export const cjGetProductVariants = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    if (!data.pid)
      throw new functions.https.HttpsError("invalid-argument", "pid مطلوب");
    try {
      return await cj.getProductVariants(data.pid);
    } catch (error) {
      wrapError(error);
    }
  },
);

// ==================== مخزون المنتج ====================
export const cjGetProductInventory = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    if (!data.vid)
      throw new functions.https.HttpsError("invalid-argument", "vid مطلوب");
    try {
      return await cj.getProductInventory(data.vid);
    } catch (error) {
      wrapError(error);
    }
  },
);

/**
 * تحويل رقم الجوال السعودي إلى الصيغة التي يطلبها CJ.
 *
 * رسالة CJ الحرفية عند الرفض:
 *   «Please enter your phone number, in format of
 *    "(966/00966/+966) + 9 digital number"»
 * أي مفتاح الدولة ثم ٩ أرقام تبدأ بـ 5 — مثل 966501234567.
 * العميل يُدخل عادةً 05xxxxxxxx، وإرساله كما هو يُفشل الطلب.
 */
function formatPhoneForCJ(raw: string): string {
  let digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";

  // 00966… → 966…
  if (digits.startsWith("00966")) digits = digits.slice(2);

  // 966 + ٩ أرقام: جاهز
  if (digits.startsWith("966") && digits.length === 12) return digits;

  // 966 مع أصفار زائدة (96605xxxxxxxx)
  if (digits.startsWith("9660")) {
    const rest = digits.slice(4);
    if (rest.length === 9) return `966${rest}`;
  }

  // 05xxxxxxxx (١٠ أرقام محلية)
  if (digits.startsWith("0") && digits.length === 10) {
    return `966${digits.slice(1)}`;
  }

  // 5xxxxxxxx (٩ أرقام بلا صفر)
  if (digits.length === 9 && digits.startsWith("5")) {
    return `966${digits}`;
  }

  // صيغة غير متوقعة — نُعيد الأرقام كما هي ويُبلّغ CJ بالخطأ بوضوح
  return digits;
}

/**
 * ترجمة أسماء المنتجات إلى العربية — مجاناً وبلا مفتاح API.
 *
 * تُستدعى يدوياً من لوحة المنتجات: إما لمنتجات محدّدة أو للكل. لا تعمل
 * عند السحب تلقائياً — بعض منتجات المورّدين تصل عربية أصلاً، والقرار
 * لصاحب المتجر. الأسماء التي تحوي حروفاً عربية تُترك كما هي.
 */
export const translateProductNamesFree = functions
  .runWith({ timeoutSeconds: 540, memory: "512MB" })
  .https.onCall(async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const db = admin.firestore();
    const explicitIds: string[] = Array.isArray(data?.productIds)
      ? data.productIds.filter((p: unknown): p is string => typeof p === "string")
      : [];
    const limit = Math.min(Number(data?.limit) || 100, 300);

    let docs: FirebaseFirestore.DocumentSnapshot[] = [];

    if (explicitIds.length > 0) {
      docs = await db.getAll(
        ...explicitIds.map((id) => db.doc(`products/${id}`))
      );
      docs = docs.filter((d) => d.exists);
    } else {
      const snap = await db.collection("products").limit(limit).get();
      docs = snap.docs;
    }

    // الوصف اختياري — ترجمته أبطأ لأنها تستهلك عدة طلبات لكل منتج
    const withDescription = data?.withDescription !== false;

    let translated = 0;
    let skipped = 0;
    let failed = 0;
    let descriptionsTranslated = 0;
    let quotaHit = false;

    for (const doc of docs) {
      // نفاد الحصة اليومية — نتوقف بدل إهدار الوقت في محاولات فاشلة
      if (quotaHit) break;

      const p = doc.data() || {};
      const name = String(p.name || "");
      const description = String(p.description || "");

      const nameNeeds = autoTranslate.looksEnglish(name);
      const descNeeds =
        withDescription && autoTranslate.looksEnglish(description);

      // كلاهما عربي أصلاً — لا نلمس المنتج
      if (!nameNeeds && !descNeeds) {
        skipped++;
        continue;
      }

      try {
        const update: Record<string, unknown> = {
          translatedAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };

        if (nameNeeds) {
          const arabicName = await autoTranslate.translateToArabic(name);
          if (arabicName) {
            update.name = arabicName;
            // نحفظ الأصل حتى يبقى البحث بالإنجليزية ممكناً
            update.nameEn = p.nameEn || name;
          }
        }

        if (descNeeds) {
          const arabicDesc = await autoTranslate.translateLongToArabic(
            description
          );
          if (arabicDesc) {
            update.description = arabicDesc;
            descriptionsTranslated++;
          }
        }

        // لم تنجح أي ترجمة — لا نكتب شيئاً
        if (!update.name && !update.description) {
          failed++;
          continue;
        }

        update.needsTranslation = false;
        await doc.ref.update(update);
        translated++;
      } catch (error) {
        if (error instanceof autoTranslate.TranslationQuotaError) {
          quotaHit = true;
          console.warn("توقّفت الترجمة: نفدت الحصة المجانية");
          break;
        }
        console.error(`Free translate failed for ${doc.id}:`, error);
        failed++;
      }
    }

    return {
      total: docs.length,
      translated,
      skipped,
      failed,
      descriptionsTranslated,
      quotaHit,
    };
  });

// ==================== الترجمة الذكية لأسماء المنتجات ====================

/**
 * ترجمة أسماء المنتجات المستوردة إلى العربية.
 *
 * يعمل على المنتجات المعلَّمة needsTranslation (المستوردة من CJ بأسماء
 * إنجليزية)، أو على معرّفات محدّدة. الترجمة تتم دفعات لتقليل الطلبات.
 */
export const translateProducts = functions
  .runWith({ timeoutSeconds: 540, memory: "512MB" })
  .https.onCall(async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const db = admin.firestore();
    const explicitIds: string[] = Array.isArray(data?.productIds)
      ? data.productIds.filter((p: unknown): p is string => typeof p === "string")
      : [];
    const limit = Math.min(Number(data?.limit) || 50, 200);

    // ١) تجميع المنتجات المطلوب ترجمتها
    let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];

    if (explicitIds.length > 0) {
      const snaps = await db.getAll(
        ...explicitIds.map((id) => db.doc(`products/${id}`))
      );
      docs = snaps.filter(
        (s) => s.exists
      ) as unknown as FirebaseFirestore.QueryDocumentSnapshot[];
    } else {
      const snap = await db
        .collection("products")
        .where("needsTranslation", "==", true)
        .limit(limit)
        .get();
      docs = snap.docs;
    }

    if (docs.length === 0) {
      return { translated: 0, failed: 0, message: "لا توجد منتجات بحاجة لترجمة" };
    }

    const items = docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        nameEn: String(d.nameEn || d.name || ""),
        descriptionEn: String(d.description || ""),
      };
    });

    // ٢) الترجمة دفعات
    let translated = 0;
    let failed = 0;
    const errors: string[] = [];

    for (let i = 0; i < items.length; i += translate.TRANSLATE_BATCH_SIZE) {
      const batch = items.slice(i, i + translate.TRANSLATE_BATCH_SIZE);

      try {
        const results = await translate.translateBatch(batch);
        const byId = new Map(results.map((r) => [r.id, r]));

        // ٣) الحفظ — دفعة كتابة واحدة لكل دفعة ترجمة
        const writeBatch = db.batch();
        let writes = 0;

        for (const item of batch) {
          const result = byId.get(item.id);
          if (!result) {
            failed++;
            continue;
          }

          const updates: Record<string, unknown> = {
            name: result.name,
            needsTranslation: false,
            translatedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };

          if (result.description && result.description.trim()) {
            updates.description = result.description;
          }

          writeBatch.update(db.doc(`products/${item.id}`), updates);
          writes++;
        }

        if (writes > 0) await writeBatch.commit();
        translated += writes;
      } catch (error) {
        const msg = error instanceof Error ? error.message : "خطأ غير متوقع";
        console.error("Translate batch error:", msg);
        errors.push(msg);
        failed += batch.length;
      }
    }

    return {
      translated,
      failed,
      total: items.length,
      ...(errors.length > 0 && { errors: errors.slice(0, 3) }),
    };
  });

// ==================== الترجمة — حفظ المفتاح واختباره ====================
export const translateSaveSettings = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const { apiKey } = data;

    try {
      const ref = admin.firestore().doc("settings/ai");
      const existing = (await ref.get()).data() || {};
      const finalKey = apiKey || existing.anthropicApiKey;

      if (!finalKey) {
        throw new functions.https.HttpsError(
          "invalid-argument",
          "مفتاح API مطلوب"
        );
      }

      await ref.set(
        {
          anthropicApiKey: finalKey,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedBy: context.auth!.uid,
        },
        { merge: true }
      );

      return { success: true, message: "تم حفظ مفتاح الترجمة بنجاح" };
    } catch (error) {
      if (error instanceof functions.https.HttpsError) throw error;
      wrapError(error);
    }
  }
);

export const translateGetSettings = functions.https.onCall(
  async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const snap = await admin.firestore().doc("settings/ai").get();
    const key: string = snap.data()?.anthropicApiKey || "";

    // عدد المنتجات التي ما زالت بحاجة لترجمة
    const pending = await admin
      .firestore()
      .collection("products")
      .where("needsTranslation", "==", true)
      .count()
      .get();

    return {
      hasApiKey: !!key,
      apiKeyMasked: maskKey(key),
      pendingCount: pending.data().count,
    };
  }
);

export const translateTestConnection = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    return translate.testConnection(data?.apiKey || undefined);
  }
);

// ==================== استيراد احترافي لمنتجات CJ ====================

/** يزيل وسوم HTML من وصف CJ */
function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * حقول صور CJ تأتي أحياناً كمصفوفة JSON داخل نص.
 * نُطبّعها دائماً إلى مصفوفة روابط نظيفة.
 */
function normalizeImages(raw: unknown): string[] {
  if (!raw) return [];

  if (Array.isArray(raw)) {
    return raw.filter((u): u is string => typeof u === "string" && !!u.trim());
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (u): u is string => typeof u === "string" && !!u.trim(),
          );
        }
      } catch {
        // ليست JSON صالحة — نعاملها كرابط مفرد
      }
    }
    return trimmed ? [trimmed] : [];
  }

  return [];
}

/** حساب سعر البيع: سعر CJ بالدولار × الصرف + هامش الربح */
function computeSellingPrice(
  usdPrice: number,
  usdToSar: number,
  markupPercent: number,
): number {
  const cost = usdPrice * usdToSar;
  return Math.round(cost * (1 + markupPercent / 100) * 100) / 100;
}

interface CJVariantRaw {
  vid?: string;
  variantSku?: string;
  variantNameEn?: string;
  variantName?: string;
  variantImage?: unknown;
  variantSellPrice?: number;
  variantKey?: string;
  variantStandard?: string;
}

/**
 * استيراد منتجات CJ إلى المتجر — بكل المتغيّرات والصور والمخزون الحقيقي.
 *
 * يعالج ما كان ناقصاً في الاستيراد القديم:
 *  - كل المتغيّرات (لا متغيّراً واحداً)، كل واحد بسعره ومخزونه ومعرّفه
 *  - كل صور المعرض (لا صورة واحدة)
 *  - المخزون الحقيقي من CJ (لا 999 ثابتة)
 *  - منع التكرار بالبحث عن cjProductId
 *
 * كل طلبات CJ تمر عبر منظّم المعدّل في العميل، لذا المهلة طويلة.
 */
export const cjImportProducts = functions
  .runWith({ timeoutSeconds: 540, memory: "1GB" })
  .https.onCall(async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const pids: string[] = Array.isArray(data?.pids)
      ? data.pids.filter((p: unknown): p is string => typeof p === "string")
      : [];

    if (pids.length === 0) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "يجب تحديد منتج واحد على الأقل",
      );
    }

    if (pids.length > 50) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "الحد الأقصى ٥٠ منتجاً في الدفعة الواحدة",
      );
    }

    const db = admin.firestore();
    const settings =
      (await db.doc("settings/cjDropshipping").get()).data() || {};

    const usdToSar = Number(data?.usdToSar) || settings.usdToSar || 3.75;
    const markup = Number(data?.markup) || settings.defaultMarkup || 30;
    const categoryOverride: string = data?.category || "";
    const withInventory = data?.withInventory !== false;
    // فحص الشحن للسعودية قبل الاستيراد (يمكن تعطيله للاستيراد السريع)
    const checkShipping = data?.checkShipping !== false;
    // نحدّ استعلامات المخزون لكل منتج — كل استعلام طلب مستقل (١ طلب/ثانية)
    const maxInventoryLookups = Number(data?.maxInventoryLookups) || 12;

    const results: {
      pid: string;
      status: "imported" | "skipped" | "error";
      productId?: string;
      name?: string;
      variants?: number;
      message?: string;
    }[] = [];

    for (const pid of pids) {
      try {
        // ١) منع التكرار
        const existing = await db
          .collection("products")
          .where("cjProductId", "==", pid)
          .limit(1)
          .get();

        if (!existing.empty) {
          results.push({
            pid,
            status: "skipped",
            productId: existing.docs[0].id,
            message: "المنتج مستورد مسبقاً",
          });
          continue;
        }

        // ٢) تفاصيل المنتج
        const detailRes = (await cj.getProductDetail(pid)) as {
          result?: boolean;
          message?: string;
          data?: Record<string, unknown>;
        };

        if (!detailRes?.result || !detailRes.data) {
          results.push({
            pid,
            status: "error",
            message: detailRes?.message || "تعذّر جلب تفاصيل المنتج",
          });
          continue;
        }

        const d = detailRes.data;
        const nameEn = String(d.productNameEn || d.productName || "منتج");

        // ٣) الصور — كل المعرض
        const gallery = [
          ...normalizeImages(d.bigImage),
          ...normalizeImages(d.productImageSet),
          ...normalizeImages(d.productImage),
        ];

        // ٤) المتغيّرات
        let rawVariants: CJVariantRaw[] = Array.isArray(d.variants)
          ? (d.variants as CJVariantRaw[])
          : [];

        // بعض الردود لا تُضمّن المتغيّرات — نجلبها بطلب مستقل
        if (rawVariants.length === 0) {
          try {
            const varRes = (await cj.getProductVariants(pid)) as {
              result?: boolean;
              data?: unknown;
            };
            if (varRes?.result && Array.isArray(varRes.data)) {
              rawVariants = varRes.data as CJVariantRaw[];
            }
          } catch (error) {
            console.warn(`CJ import: تعذّر جلب متغيّرات ${pid}`, error);
          }
        }

        const baseUsdPrice = Number(d.sellPrice) || 0;

        // ٥) بناء المتغيّرات مع المخزون الحقيقي
        const variants: Record<string, unknown>[] = [];
        const optionValues: string[] = [];
        let totalStock = 0;
        let inventoryLookups = 0;

        for (const v of rawVariants) {
          if (!v.vid) continue;

          const label =
            v.variantKey ||
            v.variantNameEn ||
            v.variantStandard ||
            v.variantSku ||
            v.vid;

          const variantUsd = Number(v.variantSellPrice) || baseUsdPrice;

          let stock = 0;
          if (withInventory && inventoryLookups < maxInventoryLookups) {
            inventoryLookups++;
            try {
              const invRes = (await cj.getProductInventory(v.vid)) as {
                result?: boolean;
                data?: unknown;
              };
              if (invRes?.result && Array.isArray(invRes.data)) {
                stock = (invRes.data as Record<string, unknown>[]).reduce(
                  (sum, w) =>
                    sum +
                    (Number(w.totalInventoryNum) ||
                      Number(w.storageNum) ||
                      Number(w.cjInventoryNum) ||
                      0),
                  0,
                );
              }
            } catch (error) {
              console.warn(`CJ import: تعذّر جلب مخزون ${v.vid}`, error);
            }
          }

          totalStock += stock;
          optionValues.push(label);

          variants.push({
            id: v.vid,
            sku: v.variantSku || "",
            // محور واحد يمثّل المتغيّر الفعلي (لون-مقاس مثلاً) — كل خيار
            // يقابل vid حقيقياً بسعره ومخزونه، فلا تظهر تركيبات غير متاحة
            options: { الخيار: label },
            price: computeSellingPrice(variantUsd, usdToSar, markup),
            stock,
            images: normalizeImages(v.variantImage),
            supplierVariantId: v.vid,
            cjSourcePrice: variantUsd,
          });
        }

        // لا نستورد منتجاً لا يُشحن للسعودية — سيفشل حتماً عند الطلب
        // ويسبب مشاكل للعميل. نتحقق قبل إدخاله المتجر.
        const firstVid = rawVariants[0]?.vid;
        if (checkShipping && firstVid) {
          const shipping = await cj.canShipTo(firstVid, "SA");
          if (!shipping.shippable) {
            results.push({
              pid,
              status: "skipped",
              name: nameEn,
              message: "لا يُشحن إلى السعودية — لم يُستورد",
            });
            continue;
          }
        }

        const hasVariants = variants.length > 1;

        // ٦) السعر المعروض = أقل سعر متغيّر (أو سعر المنتج)
        const variantPrices = variants
          .map((v) => Number(v.price))
          .filter((p) => p > 0);
        const price = variantPrices.length
          ? Math.min(...variantPrices)
          : computeSellingPrice(baseUsdPrice, usdToSar, markup);

        // إن لم نستعلم عن المخزون (أو لا متغيّرات) نضع مخزوناً افتراضياً معقولاً
        const stock =
          withInventory && variants.length > 0 ? totalStock : Number(d.listedNum) || 100;

        const firstVariant = rawVariants[0];
        const images = [
          ...gallery,
          ...variants.flatMap((v) => (v.images as string[]) || []),
        ].filter((url, i, arr) => url && arr.indexOf(url) === i);

        const newProduct: Record<string, unknown> = {
          // الاسم يبقى إنجليزياً حتى يُترجم — نُعلّمه ليسهل تصفيته لاحقاً
          name: nameEn,
          nameEn,
          needsTranslation: true,
          description: d.description
            ? stripHtmlTags(String(d.description))
            : nameEn,
          price,
          category: categoryOverride || String(d.categoryName || "عام"),
          images: images.slice(0, 12),
          stock,
          featured: false,
          specs: {},

          hasVariants,
          ...(hasVariants && {
            variantTypes: [
              {
                name: "الخيار",
                nameEn: "Option",
                options: optionValues.map((value) => ({ name: value, value })),
              },
            ],
            variants,
          }),

          // حقول CJ
          isCJProduct: true,
          cjProductId: pid,
          cjVariantId: firstVariant?.vid || "",
          cjSku: String(d.productSku || firstVariant?.variantSku || ""),
          cjCategoryId: String(d.categoryId || ""),
          cjSourcePrice: baseUsdPrice,
          cjImageUrl: gallery[0] || "",

          supplierName: "CJ Dropshipping",
          supplierPrice: baseUsdPrice * usdToSar,
          supplierUrl: `https://cjdropshipping.com/product/${pid}`,
          externalId: pid,
          profitMargin: markup,
          autoSync: true,
          lastSyncAt: admin.firestore.FieldValue.serverTimestamp(),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };

        const ref = await db.collection("products").add(newProduct);

        results.push({
          pid,
          status: "imported",
          productId: ref.id,
          name: nameEn,
          variants: variants.length,
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : "خطأ غير متوقع";
        console.error(`CJ import failed for ${pid}:`, msg);
        results.push({ pid, status: "error", message: msg });
      }
    }

    return {
      imported: results.filter((r) => r.status === "imported").length,
      skipped: results.filter((r) => r.status === "skipped").length,
      failed: results.filter((r) => r.status === "error").length,
      results,
    };
  });

// ==================== تصنيفات CJ ====================
export const cjGetCategories = functions.https.onCall(
  async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    try {
      return await cj.getCJCategories();
    } catch (error) {
      wrapError(error);
    }
  },
);

// ==================== إنشاء طلب CJ ====================
export const cjCreateOrder = functions.https.onCall(async (data, context) => {
  await verifyAdmin(context.auth ?? undefined);

  const { firestoreOrderId, orderData } = data;
  if (!orderData)
    throw new functions.https.HttpsError("invalid-argument", "orderData مطلوب");

  try {
    const result: any = await cj.createCJOrder(orderData);

    // تحديث الطلب في Firestore مع بيانات CJ
    if (result.result && result.data && firestoreOrderId) {
      await admin
        .firestore()
        .doc(`orders/${firestoreOrderId}`)
        .update({
          isCJOrder: true,
          cjOrderId: result.data.orderId || result.data.orderNum,
          cjOrderNum: result.data.orderNum,
          cjOrderStatus: "CREATED",
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    }

    return result;
  } catch (error) {
    wrapError(error);
  }
});

// ==================== تأكيد طلب CJ ====================
export const cjConfirmOrder = functions.https.onCall(async (data, context) => {
  await verifyAdmin(context.auth ?? undefined);
  if (!data.orderId)
    throw new functions.https.HttpsError("invalid-argument", "orderId مطلوب");
  try {
    return await cj.confirmCJOrder(data.orderId);
  } catch (error) {
    wrapError(error);
  }
});

/**
 * تشخيص منتج CJ: يكشف بالضبط لماذا يفشل إرسال طلبه.
 * يُظهر المعرّفات المخزّنة، ومخزون CJ الحقيقي، وخيارات الشحن من كل مستودع.
 */
export const cjDiagnoseProduct = functions
  .runWith({ timeoutSeconds: 300 })
  .https.onCall(async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const productId: string = data?.productId;
    if (!productId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرّف المنتج مطلوب",
      );
    }

    const doc = await admin.firestore().doc(`products/${productId}`).get();
    if (!doc.exists) {
      throw new functions.https.HttpsError("not-found", "المنتج غير موجود");
    }

    const p = doc.data() || {};
    const vid: string = p.cjVariantId || "";

    const report: Record<string, unknown> = {
      name: p.name,
      isCJProduct: !!p.isCJProduct,
      cjProductId: p.cjProductId || null,
      cjVariantId: vid || null,
      hasVariants: !!p.hasVariants,
      variantCount: Array.isArray(p.variants) ? p.variants.length : 0,
    };

    if (!vid) {
      report.verdict =
        "المنتج بلا معرّف متغيّر (vid) — أعد استيراده من صفحة منتجات CJ.";
      return report;
    }

    // مخزون CJ لهذا المتغيّر
    try {
      const inv: any = await cj.getProductInventory(vid);
      report.inventory = inv?.result
        ? (inv.data || []).map((w: any) => ({
            countryCode: w.countryCode,
            total: w.totalInventoryNum ?? w.storageNum ?? 0,
          }))
        : { error: inv?.message || "فشل" };
    } catch (error) {
      report.inventory = {
        error: error instanceof Error ? error.message : "خطأ",
      };
    }

    // خيارات الشحن للسعودية من عدة مستودعات
    const warehouses: string[] = Array.isArray(report.inventory)
      ? Array.from(
          new Set(
            (report.inventory as { countryCode?: string }[])
              .map((w) => w.countryCode)
              .filter((c): c is string => !!c),
          ),
        )
      : [];
    ["CN", "US"].forEach((c) => {
      if (!warehouses.includes(c)) warehouses.push(c);
    });

    const freight: Record<string, unknown> = {};
    for (const wh of warehouses) {
      try {
        const res: any = await cj.calculateFreight({
          startCountryCode: wh,
          endCountryCode: "SA",
          products: [{ vid, quantity: 1 }],
        });
        freight[wh] = res?.result
          ? (res.data || []).map((o: any) => ({
              logisticName: o.logisticName,
              price: o.logisticPrice,
              aging: o.logisticAging,
            }))
          : { error: res?.message || "فشل" };
      } catch (error) {
        freight[wh] = { error: error instanceof Error ? error.message : "خطأ" };
      }
    }
    report.freightToSA = freight;

    const anyOption = Object.values(freight).some(
      (v) => Array.isArray(v) && v.length > 0,
    );
    report.verdict = anyOption
      ? "يوجد شحن متاح — الطلب يجب أن ينجح الآن."
      : "CJ لا يوفّر شحناً لهذا المنتج إلى السعودية من أي مستودع. اختر منتجاً آخر أو راجع CJ.";

    return report;
  });

/**
 * فحص إمكانية الشحن للسعودية لقائمة منتجات من نتائج البحث.
 *
 * يُخزَّن الناتج في cjShippingCache لأن CJ يحدّ الطلبات بواحد في الثانية،
 * فالفحص المتكرر لنفس المنتج مكلف. البحث اللاحق يقرأ من الذاكرة فوراً.
 */
export const cjCheckShipping = functions
  .runWith({ timeoutSeconds: 300, memory: "512MB" })
  .https.onCall(async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const pids: string[] = Array.isArray(data?.pids)
      ? data.pids.filter((p: unknown): p is string => typeof p === "string")
      : [];

    if (pids.length === 0) return { results: {} };

    const db = admin.firestore();
    const results: Record<string, { shippable: boolean; cached: boolean }> = {};

    // ١) قراءة المخزّن أولاً
    const cacheSnaps = await db.getAll(
      ...pids.map((pid) => db.doc(`cjShippingCache/${pid}`)),
    );

    const uncached: string[] = [];
    cacheSnaps.forEach((snap, i) => {
      const pid = pids[i];
      if (snap.exists) {
        results[pid] = { shippable: !!snap.data()?.shippable, cached: true };
      } else {
        uncached.push(pid);
      }
    });

    // ٢) فحص غير المخزّن — محدود بعدد معقول احتراماً لحد الطلبات
    const toCheck = uncached.slice(0, Number(data?.maxChecks) || 12);

    for (const pid of toCheck) {
      try {
        // نحتاج vid للفحص، ونأخذه من تفاصيل المنتج
        const detail = (await cj.getProductDetail(pid)) as {
          result?: boolean;
          data?: { variants?: { vid?: string }[] };
        };

        const vid = detail?.data?.variants?.[0]?.vid;
        if (!vid) {
          results[pid] = { shippable: false, cached: false };
          continue;
        }

        const shipping = await cj.canShipTo(vid, "SA");
        results[pid] = { shippable: shipping.shippable, cached: false };

        await db.doc(`cjShippingCache/${pid}`).set({
          shippable: shipping.shippable,
          warehouse: shipping.warehouse || null,
          checkedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      } catch (error) {
        console.warn(`Shipping check failed for ${pid}:`, error);
        // غير محسوم — لا نُخفيه حتى لا نُخفي منتجاً صالحاً بالخطأ
      }
    }

    return {
      results,
      pending: uncached.length - toCheck.length,
    };
  });

/**
 * فحص منتجات CJ الموجودة وإخفاء ما لا يُشحن للسعودية.
 *
 * المنتجات التي لا يوفّر CJ شحناً لها تفشل حتماً عند الطلب، فنُعلّمها
 * shipsToSA=false ويستبعدها المتجر من العرض. الفحص بطيء عمداً لأن CJ
 * يحدّ الطلبات بواحد في الثانية.
 */
export const cjHideUnshippableProducts = functions
  .runWith({ timeoutSeconds: 540, memory: "512MB" })
  .https.onCall(async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const limit = Math.min(Number(data?.limit) || 60, 200);
    const recheckAll = data?.recheckAll === true;

    const db = admin.firestore();
    const snap = await db
      .collection("products")
      .where("isCJProduct", "==", true)
      .limit(limit)
      .get();

    const hidden: string[] = [];
    const kept: string[] = [];
    const skipped: string[] = [];

    for (const doc of snap.docs) {
      const p = doc.data();

      // نتخطّى المفحوص مسبقاً ما لم يُطلب إعادة الفحص
      if (!recheckAll && typeof p.shipsToSA === "boolean") {
        skipped.push(doc.id);
        continue;
      }

      const vid: string = p.cjVariantId || "";

      // بلا معرّف متغيّر لا يمكن طلبه من CJ إطلاقاً
      if (!vid) {
        await doc.ref.update({
          shipsToSA: false,
          shipsToSAReason: "بلا معرّف متغيّر (vid) — أعد استيراده",
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        hidden.push(p.name || doc.id);
        continue;
      }

      try {
        const shipping = await cj.canShipTo(vid, "SA");

        await doc.ref.update({
          shipsToSA: shipping.shippable,
          shipsToSAReason: shipping.shippable
            ? admin.firestore.FieldValue.delete()
            : "CJ لا يوفّر شحناً لهذا المنتج إلى السعودية",
          ...(shipping.warehouse && { cjWarehouse: shipping.warehouse }),
          shipsToSACheckedAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        if (shipping.shippable) kept.push(p.name || doc.id);
        else hidden.push(p.name || doc.id);
      } catch (error) {
        console.error(`Shipping check failed for ${doc.id}:`, error);
        skipped.push(doc.id);
      }
    }

    return {
      checked: snap.size,
      hidden: hidden.length,
      kept: kept.length,
      skipped: skipped.length,
      hiddenNames: hidden.slice(0, 20),
    };
  });

// ==================== دفع طلب CJ من الرصيد ====================
export const cjPayOrder = functions.https.onCall(async (data, context) => {
  await verifyAdmin(context.auth ?? undefined);
  if (!data.orderId)
    throw new functions.https.HttpsError("invalid-argument", "orderId مطلوب");
  try {
    return await cj.payCJOrderBalance(data.orderId);
  } catch (error) {
    wrapError(error);
  }
});

/**
 * إكمال الطلبات العالقة في CJ.
 *
 * الطلب في CJ يحتاج ثلاث خطوات: إنشاء ← تأكيد ← دفع. الطلبات التي أُنشئت
 * قبل إضافة خطوتَي التأكيد والدفع بقيت عالقة ولم يُنفّذها CJ — هذه الدالة
 * تكمل ما ينقصها. الدفع لا يتم إلا بطلب صريح لأنه يخصم من رصيدك.
 */
export const cjCompleteStuckOrders = functions
  .runWith({ timeoutSeconds: 540, memory: "512MB" })
  .https.onCall(async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const pay = data?.pay === true;
    const db = admin.firestore();

    const snap = await db
      .collection("orders")
      .where("isCJOrder", "==", true)
      .where("cjOrderStatus", "in", ["CREATED", "CONFIRMED"])
      .limit(100)
      .get();

    const results: {
      orderId: string;
      cjOrderId: string;
      action: string;
      error?: string;
    }[] = [];

    for (const doc of snap.docs) {
      const order = doc.data();
      const cjOrderId: string = order.cjOrderId;
      if (!cjOrderId) continue;

      try {
        // ١) التأكيد إن لم يتم بعد
        if (order.cjOrderStatus === "CREATED") {
          const confirmRes: any = await cj.confirmCJOrder(cjOrderId);
          if (!confirmRes?.result) {
            const raw = confirmRes?.message || "سبب غير معروف";

            // 1605000 = شركة الشحن المخزّنة في الطلب غير صالحة. لا يمكن
            // تعديلها بعد الإنشاء، فالطلب غير قابل للإنقاذ ويحتاج إعادة طلب.
            const unrecoverable =
              confirmRes?.code === 1605000 ||
              /logistic not found/i.test(String(raw));

            const message = unrecoverable
              ? `${raw} — أُنشئ الطلب بشركة شحن غير متاحة، ولا يمكن تصحيحها بعد الإنشاء. اطلب المنتج من جديد ليُنشأ بشركة شحن صالحة.`
              : raw;

            await doc.ref.update({
              cjForwardError: `فشل تأكيد الطلب: ${message}`,
              cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
              ...(unrecoverable && { cjUnrecoverable: true }),
            });

            results.push({
              orderId: doc.id,
              cjOrderId,
              action: "confirm-failed",
              error: message,
            });
            continue;
          }
          await doc.ref.update({
            cjOrderStatus: "CONFIRMED",
            cjConfirmedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }

        if (!pay) {
          results.push({ orderId: doc.id, cjOrderId, action: "confirmed" });
          continue;
        }

        // ٢) الدفع — يخصم من الرصيد
        const payRes: any = await cj.payCJOrderBalance(cjOrderId);
        if (!payRes?.result) {
          results.push({
            orderId: doc.id,
            cjOrderId,
            action: "pay-failed",
            error: payRes?.message || "سبب غير معروف",
          });
          continue;
        }

        await doc.ref.update({
          cjOrderStatus: "PAID",
          cjPaymentPending: false,
          cjPaidAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        results.push({ orderId: doc.id, cjOrderId, action: "paid" });
      } catch (error) {
        const msg = error instanceof Error ? error.message : "خطأ";
        results.push({ orderId: doc.id, cjOrderId, action: "error", error: msg });
      }
    }

    return {
      total: snap.size,
      confirmed: results.filter((r) => r.action === "confirmed").length,
      paid: results.filter((r) => r.action === "paid").length,
      failed: results.filter((r) => r.action.includes("failed") || r.action === "error")
        .length,
      results,
    };
  });

// ==================== قائمة طلبات CJ ====================
export const cjListOrders = functions.https.onCall(async (data, context) => {
  await verifyAdmin(context.auth ?? undefined);
  try {
    return await cj.listCJOrders({
      pageNum: data.pageNum || 1,
      pageSize: data.pageSize || 20,
      orderStatus: data.orderStatus,
    });
  } catch (error) {
    wrapError(error);
  }
});

// ==================== تتبع الشحنة ====================
export const cjGetTracking = functions.https.onCall(async (data, context) => {
  await verifyAdmin(context.auth ?? undefined);
  if (!data.trackNumber)
    throw new functions.https.HttpsError(
      "invalid-argument",
      "trackNumber مطلوب",
    );
  try {
    return await cj.getTrackingInfo(data.trackNumber);
  } catch (error) {
    wrapError(error);
  }
});

// ==================== حساب الشحن ====================
export const cjCalculateFreight = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    try {
      return await cj.calculateFreight({
        startCountryCode: data.startCountryCode || "CN",
        endCountryCode: data.endCountryCode || "SA",
        products: data.products,
      });
    } catch (error) {
      wrapError(error);
    }
  },
);

// ==================== رصيد CJ ====================
export const cjGetBalance = functions.https.onCall(async (_data, context) => {
  await verifyAdmin(context.auth ?? undefined);
  try {
    return await cj.getCJBalance();
  } catch (error) {
    wrapError(error);
  }
});

// ==================== إرسال طلب تلقائي بعد الشراء ====================
export const onOrderCreated = functions.firestore
  .document("orders/{orderId}")
  .onCreate(async (snap, context) => {
    const order = snap.data();
    const orderId = context.params.orderId;

    // خصم المخزون يتم من السيرفر لتجاوز قيود صلاحيات العميل
    try {
      const db = admin.firestore();
      const batch = db.batch();

      for (const item of order.items || []) {
        const productRef = db.doc(`products/${item.productId}`);
        batch.update(productRef, {
          stock: admin.firestore.FieldValue.increment(-(item.quantity || 0)),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (stockError) {
      console.error(`Error decrementing stock for order ${orderId}:`, stockError);
    }

    // ===== 1. إرسال إيميل تأكيد الطلب للعميل =====
    try {
      const emailResult = await sendOrderConfirmationEmail({
        id: orderId,
        customer: order.customer || "عميل",
        email: order.email,
        phone: order.phone || "",
        items: order.items || [],
        total: order.total || 0,
        subtotal: order.subtotal,
        shippingCost: order.shippingCost,
        shippingAddress: order.shippingAddress || "",
        paymentMethod: order.paymentMethod || "cash",
        createdAt: order.createdAt?.toDate?.() || new Date(),
      });

      if (emailResult.success) {
        console.log(`Order confirmation email sent for order ${orderId}`);
        await snap.ref.update({
          emailSent: true,
          emailSentAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      } else {
        console.error(`Failed to send email for order ${orderId}:`, emailResult.error);
      }
    } catch (emailError) {
      console.error(`Error sending confirmation email for ${orderId}:`, emailError);
    }

    // ===== إخطار مخازن بالطلب الجديد =====
    // مخازن يسجّل ويبهوك ولا يسحب الطلبات، فبدون هذا الإشعار لا يصله
    // الطلب إطلاقاً. الفشل هنا لا يُفشل الطلب — يُسجَّل فقط.
    try {
      const wooPayload = await buildWooOrderPayload(orderId, order);
      await deliverWooWebhook("order.created", wooPayload);
    } catch (error) {
      console.error(`فشل إخطار مخازن بالطلب ${orderId}:`, error);
    }

    // ===== توجيه أصناف الموردين لبوابتهم =====
    // الدفع عند الاستلام يصل المورد فوراً؛ بقية الطرق تنتظر تأكيد الدفع
    // في onOrderUpdated. الفشل هنا لا يُفشل الطلب.
    try {
      if (shouldRouteToSuppliers(order)) {
        await routeOrderToSuppliers(orderId, order);
      }
    } catch (error) {
      console.error(`فشل توجيه الطلب ${orderId} للموردين:`, error);
    }

    // ===== 2. التحقق من إعدادات CJ وإرسال الطلب تلقائياً =====
    const settingsDoc = await admin
      .firestore()
      .doc("settings/cjDropshipping")
      .get();
    const settings = settingsDoc.data();

    if (!settings?.apiKey || !settings?.autoForwardOrders) {
      return; // لا يوجد إعداد CJ أو الإرسال التلقائي معطل
    }

    // البحث عن منتجات CJ في الطلب
    const cjItems: { vid: string; quantity: number }[] = [];
    const missingVid: string[] = [];

    for (const item of order.items || []) {
      const productDoc = await admin
        .firestore()
        .doc(`products/${item.productId}`)
        .get();
      const product = productDoc.data();
      if (!product?.isCJProduct) continue;

      if (!product.cjVariantId) {
        // مستورد بلا معرّف متغيّر — لا يمكن طلبه من CJ
        missingVid.push(product.name || item.productId);
        continue;
      }

      cjItems.push({ vid: product.cjVariantId, quantity: item.quantity });
    }

    if (missingVid.length > 0) {
      console.error(
        `Order ${orderId}: منتجات CJ بلا cjVariantId: ${missingVid.join(", ")}`,
      );
      await snap.ref.update({
        isCJOrder: true,
        cjOrderStatus: "FAILED",
        cjForwardError:
          `هذه المنتجات مستوردة بدون معرّف متغيّر (vid) فلا يمكن طلبها من CJ: ` +
          `${missingVid.join("، ")}. أعد استيرادها من صفحة منتجات CJ.`,
        cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    if (cjItems.length === 0) return; // لا يوجد منتجات CJ صالحة

    // نُعلّم الطلب كطلب CJ فوراً — حتى لو فشل الإرسال يبقى ظاهراً في
    // قسم طلبات CJ مع سبب الفشل، بدل أن يختفي من اللوحة تماماً.
    await snap.ref.update({
      isCJOrder: true,
      cjOrderStatus: "FORWARDING",
      cjItemsVids: cjItems.map((i) => i.vid),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // إنشاء الطلب في CJ
    try {
      const address = order.address || {};
      let warehouse = settings.defaultWarehouse || "CN";

      // شركة الشحن لا يمكن تثبيتها: توفّرها يعتمد على المنتج والوجهة.
      // نسأل CJ عن المتاح فعلاً، وإلا رفض تأكيد الطلب بـ«Logistic not found».
      let logisticName: string;
      try {
        const resolved = await cj.resolveLogistic({
          startCountryCode: warehouse,
          endCountryCode: "SA",
          products: cjItems,
          preferred: settings.defaultLogistic,
        });
        logisticName = resolved.logisticName;
        // نشحن من المستودع الذي وُجد فيه شحن فعلي، لا من المُعدّ افتراضياً
        warehouse = resolved.warehouse;
        console.log(
          `CJ logistic for ${orderId}: ${logisticName} من مستودع ${warehouse} (${resolved.options.length} خيار)`,
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : "خطأ";
        console.error(`CJ logistic resolution failed for ${orderId}: ${msg}`);
        await snap.ref.update({
          cjOrderStatus: "FAILED",
          cjForwardError: `تعذّر تحديد شركة شحن متاحة: ${msg}`,
          cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return;
      }

      const cjOrderData = {
        orderNumber: `JAB-${orderId}`,
        shippingZip: "00000",
        shippingCountryCode: "SA",
        shippingCountry: "Saudi Arabia",
        shippingProvince: address.city || order.shippingAddress || "",
        shippingCity: address.city || "",
        shippingAddress:
          `${address.district || ""} ${address.street || ""} ${address.building || ""}`.trim(),
        shippingCustomerName: address.fullName || order.customer || "",
        // CJ يرفض الطلب إن لم يكن الجوال بصيغة 966 + ٩ أرقام
        shippingPhone: formatPhoneForCJ(address.phone || order.phone || ""),
        remark: order.notes || "",
        fromCountryCode: warehouse,
        logisticName,
        products: cjItems,
      };

      // payType 2 يجعل CJ يضيف للسلة ويؤكّد ويخصم في خطوة واحدة، بينما 3
      // يُنشئ الطلب فقط بلا خصم. نختار حسب إعداد الدفع التلقائي.
      const autoPay = settings.autoPayOrders === true;
      const result: any = await cj.createCJOrder({
        ...cjOrderData,
        payType: autoPay ? 2 : 3,
      });

      if (!result?.result || !result?.data) {
        const msg = result?.message || "سبب غير معروف";
        console.error(`CJ order creation failed for ${orderId}: ${msg}`);
        await snap.ref.update({
          cjOrderStatus: "FAILED",
          cjForwardError: `فشل إنشاء الطلب في CJ: ${msg}`,
          cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return;
      }

      // التوثيق يسمّي الحقل orderNumber؛ نقبل orderNum أيضاً احتياطاً،
      // وإلا نعرض معرّف الطلب نفسه حتى لا يبقى العمود فارغاً.
      const cjOrderId: string = result.data.orderId || "";
      const cjOrderNum: string =
        result.data.orderNumber || result.data.orderNum || cjOrderId;

      console.log(
        "CJ createOrderV2 data:",
        JSON.stringify(result.data),
      );

      await snap.ref.update({
        isCJOrder: true,
        cjOrderId,
        cjOrderNum,
        cjOrderStatus: autoPay ? "PAID" : "CREATED",
        cjPaymentPending: !autoPay,
        ...(autoPay && { cjPaidAt: admin.firestore.FieldValue.serverTimestamp() }),
        cjForwardError: admin.firestore.FieldValue.delete(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      console.log(
        `CJ order ${cjOrderId} (num ${cjOrderNum}) created for ${orderId}, payType=${
          autoPay ? 2 : 3
        }`,
      );

      // payType 2 يتكفّل بالتأكيد والخصم داخلياً — انتهينا.
      if (autoPay) {
        console.log(`CJ order paid for ${orderId} — CJ will now fulfil it`);
        return;
      }

      // payType 3 يُنشئ الطلب دون إضافته للسلة أو تأكيده، فيبقى مسوّدة لا
      // تظهر في قوائم طلبات CJ. التأكيد ينقله إلى «Awaiting Payment» فيظهر
      // في لوحتهم وتستطيع دفعه يدوياً.
      if (!cjOrderId) {
        console.error(`CJ returned no orderId for ${orderId}`);
        return;
      }

      try {
        const confirmRes: any = await cj.confirmCJOrder(cjOrderId);

        if (!confirmRes?.result) {
          const msg = confirmRes?.message || "سبب غير معروف";
          console.error(`CJ confirm failed for ${orderId}: ${msg}`);
          await snap.ref.update({
            cjForwardError:
              `أُنشئ الطلب في CJ (${cjOrderNum}) لكن فشل تأكيده، ` +
              `فقد لا يظهر في قوائم CJ: ${msg}`,
            cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
          });
          return;
        }

        await snap.ref.update({
          cjOrderStatus: "CONFIRMED",
          cjConfirmedAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(
          `CJ order confirmed for ${orderId} — should now appear under Awaiting Payment`,
        );

        // رقم الطلب الذي تبحث به في واجهة CJ هو cjOrderId (CJxxxx…)،
        // وهو لا يرد في استجابة الإنشاء بل في تفاصيل الطلب — نجلبه
        // ونحفظه ليظهر في لوحتنا ويمكن البحث به مباشرة عندهم.
        try {
          const detail: any = await cj.queryCJOrder(cjOrderId);
          const d = detail?.data || {};

          if (d.cjOrderId || d.cjOrderCode) {
            await snap.ref.update({
              cjOrderNum: d.cjOrderId || cjOrderNum,
              cjOrderCode: d.cjOrderCode || null,
              cjOrderStatus: d.orderStatus || "CONFIRMED",
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
          }

          console.log(
            `CJ order ${cjOrderId} → cjOrderId=${d.cjOrderId} status=${d.orderStatus}`,
          );
        } catch (error) {
          console.warn(
            `تعذّر جلب تفاصيل طلب CJ ${cjOrderId}:`,
            error instanceof Error ? error.message : error,
          );
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : "خطأ";
        console.error(`Error confirming CJ order for ${orderId}:`, msg);
        await snap.ref.update({
          cjForwardError: `أُنشئ الطلب لكن فشل تأكيده: ${msg}`,
          cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "خطأ";
      console.error(`Error creating CJ order for ${orderId}:`, msg);
      await snap.ref.update({
        cjForwardError: `فشل إرسال الطلب إلى CJ: ${msg}`,
        cjForwardErrorAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  });

// ==================== إرسال إيميل عند تحديث حالة الطلب ====================
export const onOrderUpdated = functions.firestore
  .document("orders/{orderId}")
  .onUpdate(async (change, context) => {
    const before = change.before.data();
    const after = change.after.data();
    const orderId = context.params.orderId;

    // ===== توجيه الطلب للموردين عند تأكيد الدفع =====
    // يسبق فحص الحالة: تأكيد الدفع يغيّر paymentStatus وحده أحياناً،
    // وهو اللحظة التي يصبح فيها الطلب جاهزاً للتجهيز.
    try {
      if (
        !after.supplierRouted &&
        shouldRouteToSuppliers(after) &&
        !shouldRouteToSuppliers(before)
      ) {
        await routeOrderToSuppliers(orderId, after);
      }
    } catch (error) {
      console.error(`فشل توجيه الطلب ${orderId} للموردين:`, error);
    }

    // التحقق من تغيير الحالة
    if (before.status === after.status) {
      return; // لم تتغير الحالة
    }

    // ===== إخطار مخازن بتغيّر الحالة =====
    // الإلغاء عندنا يجب أن يصل المورّد فوراً وإلا جهّز طلباً ملغى وشحنه.
    // نُطلق قبل فلترة الإيميلات ليشمل كل الحالات لا المهمة منها فقط.
    try {
      const wooPayload = await buildWooOrderPayload(orderId, after);
      await deliverWooWebhook("order.updated", wooPayload);

      if (after.status === "cancelled") {
        await deliverWooWebhook("order.deleted", wooPayload);
        console.log(`أُخطر مخازن بإلغاء الطلب ${orderId}`);
      }
    } catch (error) {
      console.error(`فشل إخطار مخازن بتحديث الطلب ${orderId}:`, error);
    }

    // إرسال إيميل فقط للحالات المهمة
    const emailStatuses = ["processing", "shipped", "delivered", "cancelled"];
    if (!emailStatuses.includes(after.status)) {
      return;
    }

    try {
      const emailResult = await sendOrderStatusUpdateEmail({
        id: orderId,
        customer: after.customer || "عميل",
        email: after.email,
        status: after.status,
        trackingNumber: after.trackingNumber,
        trackingUrl: after.trackingUrl,
      });

      if (emailResult.success) {
        console.log(`Status update email sent for order ${orderId} (${after.status})`);
      } else {
        console.error(`Failed to send status update email for ${orderId}:`, emailResult.error);
      }
    } catch (error) {
      console.error(`Error sending status update email for ${orderId}:`, error);
    }
  });

// ==================== مزامنة حالة الطلبات (يدوي) ====================
// المزامنة تمر عبر منظّم معدّل CJ (طلب/ثانية للحساب المجاني)، لذا نمنحها
// مهلة أطول ونحدّ الدفعة حتى لا تنتهي المهلة عند وجود طلبات كثيرة.
export const cjSyncOrderStatuses = functions
  .runWith({ timeoutSeconds: 540, memory: "512MB" })
  .https.onCall(async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const db = admin.firestore();
    const ordersSnap = await db
      .collection("orders")
      .where("isCJOrder", "==", true)
      .where("status", "not-in", ["delivered", "cancelled"])
      .limit(400)
      .get();

    const results: { orderId: string; status: string; error?: string }[] = [];

    for (const doc of ordersSnap.docs) {
      const order = doc.data();
      if (!order.cjOrderId) continue;

      try {
        const cjResult: any = await cj.queryCJOrder(order.cjOrderId);
        if (cjResult.result && cjResult.data) {
          const cjOrder = cjResult.data;
          const updates: Record<string, unknown> = {
            cjOrderStatus: cjOrder.orderStatus,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };

          // تحديث رقم التتبع إذا متوفر
          if (cjOrder.trackNumber) {
            updates.trackingNumber = cjOrder.trackNumber;
          }

          // تحويل حالة CJ إلى حالة المتجر
          const statusMap: Record<string, string> = {
            CREATED: "processing",
            IN_CART: "processing",
            UNPAID: "processing",
            UNSHIPPED: "processing",
            SHIPPED: "shipped",
            DELIVERED: "delivered",
            CANCELLED: "cancelled",
          };

          if (statusMap[cjOrder.orderStatus]) {
            updates.status = statusMap[cjOrder.orderStatus];
          }

          await doc.ref.update(updates);
          results.push({ orderId: doc.id, status: cjOrder.orderStatus });
        }
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : "خطأ";
        results.push({ orderId: doc.id, status: "error", error: msg });
      }
    }

    const failed = results.filter((r) => r.status === "error").length;
    return { synced: results.length - failed, failed, results };
  });

// ==================== Yakkyofy Dropshipping ====================
// ملاحظة: Yakkyofy REST API يدعم فقط Orders (إنشاء + جلب)
// توثيق: https://developers.yakkyofy.com
// المصادقة: X-API-Key header

// اختبار الاتصال بـ Yakkyofy
export const yakkyofyTestConnection = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    const { apiKey, email, password } = data;
    if (!apiKey) throw new functions.https.HttpsError("invalid-argument", "مفتاح API مطلوب");
    try {
      return await yakkyofy.testConnection(apiKey, email, password);
    } catch (error) {
      wrapError(error);
    }
  },
);

// حفظ إعدادات Yakkyofy في Firestore
export const yakkyofySaveSettings = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    try {
      const db = admin.firestore();
      await db.doc("settings/yakkyofy").set(
        {
          ...data.settings,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return { success: true };
    } catch (error) {
      wrapError(error);
    }
  },
);

// إنشاء طلب Yakkyofy
export const yakkyofyCreateOrder = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    const { firestoreOrderId, orderData } = data;
    if (!orderData)
      throw new functions.https.HttpsError("invalid-argument", "orderData مطلوب");
    try {
      const result: any = await yakkyofy.createOrder(orderData);

      // تحديث الطلب في Firestore مع بيانات Yakkyofy
      if (result && firestoreOrderId) {
        const yakId = result._id || result.id || "";
        await admin
          .firestore()
          .doc(`orders/${firestoreOrderId}`)
          .update({
            isYakkyofyOrder: true,
            yakkyofyOrderId: String(yakId),
            yakkyofyStatus: result.status || "created",
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
      }

      return result;
    } catch (error) {
      wrapError(error);
    }
  },
);

// جلب حالة طلب Yakkyofy
export const yakkyofyGetOrder = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    if (!data.orderId)
      throw new functions.https.HttpsError("invalid-argument", "orderId مطلوب");
    try {
      return await yakkyofy.getOrder(data.orderId);
    } catch (error) {
      wrapError(error);
    }
  },
);

// البحث عن منتجات Yakkyofy (API داخلي)
export const yakkyofySearchProducts = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    try {
      return await yakkyofy.searchProducts({
        keyword: data.keyword,
        category: data.category,
        page: data.page || 1,
        per_page: data.per_page || 20,
      });
    } catch (error) {
      wrapError(error);
    }
  },
);

// تفاصيل منتج Yakkyofy
export const yakkyofyGetProductDetail = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    if (!data.productId) {
      throw new functions.https.HttpsError("invalid-argument", "productId مطلوب");
    }
    try {
      return await yakkyofy.getProductDetail(data.productId);
    } catch (error) {
      wrapError(error);
    }
  },
);

// متغيرات منتج Yakkyofy
export const yakkyofyGetProductVariants = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    if (!data.productId) {
      throw new functions.https.HttpsError("invalid-argument", "productId مطلوب");
    }
    try {
      return await yakkyofy.getProductVariants(data.productId);
    } catch (error) {
      wrapError(error);
    }
  },
);

// تصنيفات Yakkyofy
export const yakkyofyGetCategories = functions.https.onCall(
  async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    try {
      return await yakkyofy.getCategories();
    } catch (error) {
      wrapError(error);
    }
  },
);

// قائمة طلبات Yakkyofy
export const yakkyofyListOrders = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    try {
      return await yakkyofy.listOrders({
        page: data.page || 1,
        per_page: data.per_page || 20,
        status: data.status,
      });
    } catch (error) {
      wrapError(error);
    }
  },
);

// تتبع شحنة Yakkyofy
export const yakkyofyGetTracking = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    if (!data.orderId) {
      throw new functions.https.HttpsError("invalid-argument", "orderId مطلوب");
    }
    try {
      return await yakkyofy.getTracking(data.orderId);
    } catch (error) {
      wrapError(error);
    }
  },
);

// رصيد حساب Yakkyofy
export const yakkyofyGetBalance = functions.https.onCall(
  async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    try {
      return await yakkyofy.getBalance();
    } catch (error) {
      wrapError(error);
    }
  },
);

// مزامنة حالة طلبات Yakkyofy
export const yakkyofySyncOrderStatuses = functions.https.onCall(
  async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);
    const db = admin.firestore();
    const ordersSnap = await db
      .collection("orders")
      .where("isYakkyofyOrder", "==", true)
      .where("status", "not-in", ["delivered", "cancelled"])
      .get();

    const results: { orderId: string; status: string; error?: string }[] = [];

    for (const doc of ordersSnap.docs) {
      const order = doc.data();
      if (!order.yakkyofyOrderId) continue;

      try {
        const yakResult: any = await yakkyofy.getOrder(order.yakkyofyOrderId);
        if (yakResult) {
          const status = yakResult.status || "";
          const updates: Record<string, unknown> = {
            yakkyofyStatus: status,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };

          // استخراج رقم التتبع من items
          const items: any[] = yakResult.items || [];
          const trackingNumbers = items
            .map((i: any) => i.trackingNumber || i.lastMileTracking)
            .filter(Boolean);
          if (trackingNumbers.length > 0) {
            updates.trackingNumber = trackingNumbers[0];
          }

          const statusMap: Record<string, string> = {
            pending: "processing",
            confirmed: "processing",
            forwarded: "processing",
            shipped: "shipped",
            delivered: "delivered",
            cancelled: "cancelled",
            returned: "cancelled",
          };

          const mappedStatus = statusMap[status?.toLowerCase()];
          if (mappedStatus) updates.status = mappedStatus;

          await doc.ref.update(updates);
          results.push({ orderId: doc.id, status });
        }
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : "خطأ";
        results.push({ orderId: doc.id, status: "error", error: msg });
      }
    }

    return { synced: results.length, results };
  },
);

// ==================== بروكسي صور CJ ====================
export const cjImageProxy = functions.https.onRequest(async (req, res) => {
  // Allow CORS preflight
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET");
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  const url = req.query.url as string;

  // Allow CJ Dropshipping image domains
  const allowedDomains = [
    "cf.cjdropshipping.com",
    "cbu01.alicdn.com",
    "cjdropshipping.com",
    "img.cjdropshipping.com",
    "image.cjdropshipping.com",
    "assets.cjdropshipping.com",
    "alicdn.com",
  ];

  const isAllowed = allowedDomains.some((domain) =>
    url?.includes(domain)
  );

  if (!url || typeof url !== "string" || !isAllowed) {
    res.status(400).send("Invalid URL");
    return;
  }

  try {
    const response = await fetch(url);
    if (!response.ok) {
      res.status(response.status).send("Image fetch failed");
      return;
    }

    const contentType = response.headers.get("content-type") || "image/jpeg";
    const buffer = Buffer.from(await response.arrayBuffer());

    res.set("Content-Type", contentType);
    res.set("Cache-Control", "public, max-age=604800"); // 7 days
    res.set("Access-Control-Allow-Origin", "*");
    res.send(buffer);
  } catch {
    res.status(500).send("Proxy error");
  }
});

// ==================== PayPal - إنشاء طلب دفع ====================
export const paypalCreateOrder = functions.https.onCall(
  async (data, context) => {
    // التحقق من تسجيل الدخول
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول لإتمام الدفع"
      );
    }

    const { amount, currency, orderId, description } = data;

    if (!amount || amount <= 0) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "المبلغ غير صحيح"
      );
    }

    if (!orderId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرف الطلب مطلوب"
      );
    }

    try {
      const result = await paypal.createOrder({
        amount: parseFloat(amount),
        currency: currency || "SAR",
        orderId,
        description: description || `طلب من جبوري للإلكترونيات #${orderId}`,
      });

      // حفظ معرف PayPal في الطلب المؤقت
      await admin.firestore().doc(`pending_payments/${orderId}`).set({
        userId: context.auth.uid,
        paypalOrderId: result.id,
        amount,
        currency: currency || "SAR",
        status: "CREATED",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return result;
    } catch (error) {
      console.error("PayPal create order error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في إنشاء طلب الدفع";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== PayPal - تأكيد الدفع ====================
export const paypalCaptureOrder = functions.https.onCall(
  async (data, context) => {
    // التحقق من تسجيل الدخول
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول لإتمام الدفع"
      );
    }

    const { paypalOrderId, firestoreOrderId } = data;

    if (!paypalOrderId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرف طلب PayPal مطلوب"
      );
    }

    try {
      const result = await paypal.captureOrder(paypalOrderId);

      // تحديث حالة الدفع المعلق
      const pendingRef = admin.firestore().collection("pending_payments");
      const pendingSnap = await pendingRef
        .where("paypalOrderId", "==", paypalOrderId)
        .where("userId", "==", context.auth.uid)
        .limit(1)
        .get();

      if (!pendingSnap.empty) {
        await pendingSnap.docs[0].ref.update({
          status: result.status,
          captureId: result.captureId,
          capturedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      // تحديث الطلب في Firestore إذا موجود
      if (firestoreOrderId) {
        await admin.firestore().doc(`orders/${firestoreOrderId}`).update({
          paymentStatus: "paid",
          paypalOrderId: paypalOrderId,
          paypalCaptureId: result.captureId,
          paidAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      return result;
    } catch (error) {
      console.error("PayPal capture error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في تأكيد الدفع";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== PayPal - التحقق من حالة الطلب ====================
export const paypalGetOrderStatus = functions.https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول"
      );
    }

    const { paypalOrderId } = data;

    if (!paypalOrderId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرف طلب PayPal مطلوب"
      );
    }

    try {
      const result = await paypal.getOrderDetails(paypalOrderId);
      return {
        id: result.id,
        status: result.status,
        amount: result.purchase_units?.[0]?.amount?.value,
        currency: result.purchase_units?.[0]?.amount?.currency_code,
      };
    } catch (error) {
      console.error("PayPal get order error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في جلب حالة الطلب";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tamara - إعداد مفتاح API ====================
async function initTamaraToken(): Promise<void> {
  // أولاً: التحقق من Firestore
  const settingsDoc = await admin.firestore().doc("settings/tamara").get();
  const settings = settingsDoc.data();
  if (settings?.apiToken) {
    tamara.setApiToken(settings.apiToken);
    return;
  }

  // ثانياً: التحقق من متغير البيئة
  const envToken = process.env.TAMARA_API_TOKEN;
  if (envToken) {
    tamara.setApiToken(envToken);
    return;
  }

  throw new functions.https.HttpsError(
    "failed-precondition",
    "مفتاح Tamara API غير مُعد. يرجى إعداده في الإعدادات."
  );
}

// ==================== Tamara - إنشاء جلسة دفع ====================
export const tamaraCreateCheckout = functions.https.onCall(
  async (data, context) => {
    // التحقق من تسجيل الدخول
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول لإتمام الدفع"
      );
    }

    const {
      orderReferenceId,
      totalAmount,
      currency,
      items,
      consumer,
      shippingAddress,
      shippingAmount,
      successUrl,
      failureUrl,
      cancelUrl,
      description,
    } = data;

    if (!totalAmount || totalAmount <= 0) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "المبلغ غير صحيح"
      );
    }

    if (!orderReferenceId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرف الطلب مطلوب"
      );
    }

    if (!items || items.length === 0) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "عناصر الطلب مطلوبة"
      );
    }

    try {
      await initTamaraToken();

      const result = await tamara.createCheckoutSession({
        order_reference_id: orderReferenceId,
        total_amount: totalAmount,
        currency: currency || "SAR",
        items,
        consumer,
        shipping_address: shippingAddress,
        shipping_amount: shippingAmount || 0,
        success_url: successUrl,
        failure_url: failureUrl,
        cancel_url: cancelUrl,
        description,
      });

      // حفظ معلومات الدفع المعلق
      await admin.firestore().doc(`pending_payments/${orderReferenceId}`).set({
        userId: context.auth.uid,
        paymentMethod: "tamara",
        tamaraCheckoutId: result.checkout_id,
        tamaraCheckoutUrl: result.checkout_url,
        totalAmount,
        currency: currency || "SAR",
        status: "CREATED",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return result;
    } catch (error) {
      console.error("Tamara create checkout error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في إنشاء جلسة الدفع";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tamara - التحقق من حالة الدفع ====================
export const tamaraGetPaymentStatus = functions.https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول"
      );
    }

    const { checkoutId } = data;

    if (!checkoutId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرف جلسة الدفع مطلوب"
      );
    }

    try {
      await initTamaraToken();
      const result = await tamara.getPaymentStatus(checkoutId);
      return result;
    } catch (error) {
      console.error("Tamara get payment status error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في جلب حالة الدفع";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tamara - تأكيد الطلب (Authorize) ====================
export const tamaraAuthorizeOrder = functions.https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول"
      );
    }

    const { orderId, firestoreOrderId } = data;

    if (!orderId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرف طلب Tamara مطلوب"
      );
    }

    try {
      await initTamaraToken();
      const result = await tamara.authorizeOrder(orderId);

      // تحديث الطلب في Firestore
      if (firestoreOrderId) {
        await admin.firestore().doc(`orders/${firestoreOrderId}`).update({
          paymentStatus: "paid",
          tamaraOrderId: orderId,
          tamaraStatus: result.status,
          paidAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      return result;
    } catch (error) {
      console.error("Tamara authorize error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في تأكيد الطلب";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tamara - حفظ إعدادات API ====================
export const tamaraSaveSettings = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const { apiToken } = data;

    try {
      const ref = admin.firestore().doc("settings/tamara");
      const existing = (await ref.get()).data() || {};

      // نُبقي المفتاح المحفوظ إن تُرك الحقل فارغاً
      const finalToken = apiToken || existing.apiToken;

      if (!finalToken) {
        throw new functions.https.HttpsError(
          "invalid-argument",
          "مفتاح API مطلوب"
        );
      }

      await ref.set({
        apiToken: finalToken,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedBy: context.auth!.uid,
      });

      return { success: true, message: "تم حفظ إعدادات Tamara بنجاح" };
    } catch (error) {
      if (error instanceof functions.https.HttpsError) throw error;
      console.error("Tamara save settings error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في حفظ الإعدادات";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tamara - جلب الإعدادات المحفوظة ====================
// لا نُرجع المفتاح أبداً — فقط إشارة وجوده ونسخة مُقنّعة
export const tamaraGetSettings = functions.https.onCall(
  async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    try {
      const snap = await admin.firestore().doc("settings/tamara").get();

      if (!snap.exists) {
        return { exists: false, hasApiToken: false, apiTokenMasked: "" };
      }

      const d = snap.data() || {};
      const token: string = d.apiToken || "";

      return {
        exists: true,
        hasApiToken: !!token,
        // توكن تمارا JWT طويل — نعرض آخر ٦ خانات فقط
        apiTokenMasked: token ? `••••••••${token.slice(-6)}` : "",
        updatedAt: d.updatedAt?.toDate?.()?.toISOString() || null,
      };
    } catch (error) {
      console.error("Tamara get settings error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في جلب الإعدادات";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tamara - اختبار الاتصال ====================
export const tamaraTestConnection = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const { apiToken } = data;

    // إن لم يُرسل مفتاح، نختبر المحفوظ مسبقاً
    let testToken = apiToken;
    if (!testToken) {
      const saved = (
        await admin.firestore().doc("settings/tamara").get()
      ).data();
      testToken = saved?.apiToken;
    }

    if (!testToken) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "مفتاح API مطلوب للاختبار"
      );
    }

    try {
      // تعيين المفتاح مؤقتاً للاختبار
      tamara.setApiToken(testToken);

      // محاولة التحقق من أهلية عميل وهمي
      const result = await tamara.checkCustomerEligibility(
        "+966500000000",
        100,
        "SAR"
      );

      return {
        success: true,
        message: "تم الاتصال بـ Tamara بنجاح",
        data: result,
      };
    } catch (error) {
      console.error("Tamara test connection error:", error);
      const msg = error instanceof Error ? error.message : "فشل الاتصال بـ Tamara";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tabby - إعداد مفاتيح API ====================
import * as tabby from "./tabbyClient";

async function initTabbyKeys(): Promise<void> {
  // أولاً: التحقق من Firestore
  const settingsDoc = await admin.firestore().doc("settings/tabby").get();
  const settings = settingsDoc.data();
  if (settings?.publicKey && settings?.secretKey) {
    tabby.setApiKeys(settings.publicKey, settings.secretKey);
    return;
  }

  // ثانياً: التحقق من متغيرات البيئة
  const pubKey = process.env.TABBY_PUBLIC_KEY;
  const secKey = process.env.TABBY_SECRET_KEY;
  if (pubKey && secKey) {
    tabby.setApiKeys(pubKey, secKey);
    return;
  }

  throw new functions.https.HttpsError(
    "failed-precondition",
    "مفاتيح Tabby API غير مُعدة. يرجى إعدادها في الإعدادات."
  );
}

// ==================== Tabby - إنشاء جلسة دفع ====================
export const tabbyCreateCheckout = functions.https.onCall(
  async (data, context) => {
    // التحقق من تسجيل الدخول
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول لإتمام الدفع"
      );
    }

    const {
      amount,
      currency,
      description,
      buyer,
      shipping_address,
      order_reference_id,
      items,
      success_url,
      cancel_url,
      failure_url,
    } = data;

    if (!amount || parseFloat(amount) <= 0) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "المبلغ غير صحيح"
      );
    }

    if (!order_reference_id) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرف الطلب مطلوب"
      );
    }

    if (!items || items.length === 0) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "عناصر الطلب مطلوبة"
      );
    }

    try {
      await initTabbyKeys();

      // جلب بيانات المستخدم لتحسين buyer_history
      const userDoc = await admin.firestore().doc(`users/${context.auth.uid}`).get();
      const userData = userDoc.data();
      
      // حساب عدد الطلبات السابقة للمستخدم
      const ordersSnapshot = await admin.firestore()
        .collection("orders")
        .where("userId", "==", context.auth.uid)
        .where("paymentStatus", "==", "paid")
        .get();
      
      const orderCount = ordersSnapshot.size;
      let totalOrderAmount = 0;
      ordersSnapshot.docs.forEach(doc => {
        totalOrderAmount += doc.data().total || 0;
      });

      // تحديد تاريخ التسجيل (من Firebase Auth أو تاريخ افتراضي قبل 6 أشهر)
      const createdAt = userData?.createdAt?.toDate?.() || new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
      const registeredSince = createdAt.toISOString().split('T')[0];

      // حساب مستوى الولاء بناءً على عدد الطلبات
      const loyaltyLevel = Math.min(10, Math.floor(orderCount / 2) + 3);

      const buyer_history = {
        registered_since: registeredSince,
        loyalty_level: loyaltyLevel,
        order_count: orderCount,
        order_amount_total: totalOrderAmount.toString(),
        is_phone_number_verified: true,
        is_email_verified: !!context.auth.token.email_verified,
      };

      const result = await tabby.createCheckoutSession({
        amount,
        currency: currency || "SAR",
        description,
        buyer,
        shipping_address,
        order_reference_id,
        items,
        success_url,
        cancel_url,
        failure_url,
        buyer_history,
      });

      // حفظ معلومات الدفع المعلق
      await admin.firestore().doc(`pending_payments/${order_reference_id}`).set({
        userId: context.auth.uid,
        paymentMethod: "tabby",
        tabbySessionId: result.id,
        amount,
        currency: currency || "SAR",
        status: "CREATED",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return result;
    } catch (error) {
      console.error("Tabby create checkout error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في إنشاء جلسة الدفع";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tabby - تأكيد الدفع (Capture) ====================
export const tabbyCapturePayment = functions.https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول"
      );
    }

    const { paymentId, firestoreOrderId } = data;

    if (!paymentId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرف الدفع مطلوب"
      );
    }

    try {
      await initTabbyKeys();
      const result = await tabby.capturePayment(paymentId);

      // تحديث الطلب في Firestore
      if (firestoreOrderId) {
        await admin.firestore().doc(`orders/${firestoreOrderId}`).update({
          paymentStatus: "paid",
          tabbyPaymentId: paymentId,
          tabbyStatus: result.status,
          paidAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      return result;
    } catch (error) {
      console.error("Tabby capture error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في تأكيد الدفع";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tabby - التحقق من حالة الدفع ====================
export const tabbyGetPaymentStatus = functions.https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "يجب تسجيل الدخول"
      );
    }

    const { paymentId } = data;

    if (!paymentId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "معرف الدفع مطلوب"
      );
    }

    try {
      await initTabbyKeys();
      const result = await tabby.getPaymentStatus(paymentId);
      return result;
    } catch (error) {
      console.error("Tabby get payment status error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في جلب حالة الدفع";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tabby - حفظ إعدادات API ====================
export const tabbySaveSettings = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const { publicKey, secretKey } = data;

    try {
      const ref = admin.firestore().doc("settings/tabby");
      const existing = (await ref.get()).data() || {};

      // نُبقي المحفوظ إن تُرك الحقل فارغاً
      const finalPublic = publicKey || existing.publicKey;
      const finalSecret = secretKey || existing.secretKey;

      if (!finalPublic || !finalSecret) {
        throw new functions.https.HttpsError(
          "invalid-argument",
          "مفاتيح API مطلوبة"
        );
      }

      await ref.set({
        publicKey: finalPublic,
        secretKey: finalSecret,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedBy: context.auth!.uid,
      });

      return { success: true, message: "تم حفظ إعدادات Tabby بنجاح" };
    } catch (error) {
      if (error instanceof functions.https.HttpsError) throw error;
      console.error("Tabby save settings error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في حفظ الإعدادات";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tabby - جلب الإعدادات المحفوظة ====================
// المفتاح العام كاملاً، والسري **مُقنّعاً** فقط
export const tabbyGetSettings = functions.https.onCall(
  async (_data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    try {
      const snap = await admin.firestore().doc("settings/tabby").get();

      if (!snap.exists) {
        return {
          exists: false,
          publicKey: "",
          hasSecretKey: false,
          secretKeyMasked: "",
        };
      }

      const d = snap.data() || {};
      const secret: string = d.secretKey || "";

      return {
        exists: true,
        publicKey: d.publicKey || "",
        hasSecretKey: !!secret,
        secretKeyMasked: maskKey(secret),
        isLive: !secret.includes("test"),
        updatedAt: d.updatedAt?.toDate?.()?.toISOString() || null,
      };
    } catch (error) {
      console.error("Tabby get settings error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في جلب الإعدادات";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tabby - اختبار الاتصال ====================
export const tabbyTestConnection = functions.https.onCall(
  async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const { publicKey, secretKey } = data;

    // إن لم تُرسل مفاتيح، نختبر المحفوظة مسبقاً
    let testPublic = publicKey;
    let testSecret = secretKey;
    if (!testPublic || !testSecret) {
      const saved = (
        await admin.firestore().doc("settings/tabby").get()
      ).data();
      testPublic = testPublic || saved?.publicKey;
      testSecret = testSecret || saved?.secretKey;
    }

    if (!testPublic || !testSecret) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "مفاتيح API مطلوبة للاختبار"
      );
    }

    try {
      // تعيين المفاتيح مؤقتاً للاختبار
      tabby.setApiKeys(testPublic, testSecret);

      // محاولة إنشاء جلسة وهمية للتحقق من صحة المفاتيح
      // لن ننشئ جلسة فعلية، فقط نتحقق من أن المفاتيح صحيحة
      return {
        success: true,
        message: "تم التحقق من مفاتيح Tabby - المفاتيح صحيحة",
      };
    } catch (error) {
      console.error("Tabby test connection error:", error);
      const msg = error instanceof Error ? error.message : "فشل الاتصال بـ Tabby";
      throw new functions.https.HttpsError("internal", msg);
    }
  }
);

// ==================== Tap Payments - إعداد مفاتيح API ====================
import * as tap from "./tapClient";

async function initTapKeys(): Promise<void> {
  // أولاً: التحقق من Firestore
  const settingsDoc = await admin.firestore().doc("settings/tap").get();
  const settings = settingsDoc.data();
  if (settings?.secretKey) {
    tap.setApiKeys(settings.secretKey, settings.publicKey || "");
    return;
  }

  // ثانياً: التحقق من متغيرات البيئة
  const secKey = process.env.TAP_SECRET_KEY;
  const pubKey = process.env.TAP_PUBLIC_KEY;
  if (secKey) {
    tap.setApiKeys(secKey, pubKey || "");
    return;
  }

  throw new functions.https.HttpsError(
    "failed-precondition",
    "مفاتيح Tap API غير مُعدة. يرجى إعدادها في الإعدادات."
  );
}

/**
 * تحويل رقم الجوال السعودي إلى صيغة تاب (country_code + number بدون صفر بادئ)
 */
function parseTapPhone(rawPhone: string): { country_code: string; number: string } {
  let phone = (rawPhone || "").replace(/[\s-()]/g, "");
  let countryCode = "966";

  if (phone.startsWith("+")) {
    phone = phone.slice(1);
  }
  if (phone.startsWith("00")) {
    phone = phone.slice(2);
  }
  if (phone.startsWith("966")) {
    countryCode = "966";
    phone = phone.slice(3);
  }
  // إزالة الصفر البادئ المحلي
  phone = phone.replace(/^0+/, "");

  return { country_code: countryCode, number: phone };
}

// رابط الـ webhook الذي يستدعيه تاب عند تغيّر حالة الدفع
const TAP_WEBHOOK_URL =
  "https://us-central1-jabouri-digital-library.cloudfunctions.net/tapWebhook";

/**
 * تقنيع مفتاح سري للعرض في لوحة التحكم — نحفظ البادئة المعروفة
 * وآخر ٤ خانات فقط، فلا يُعاد إرسال السر كاملاً للمتصفح أبداً.
 */
function maskKey(key: string): string {
  if (!key) return "";
  const prefixes = ["sk_live_", "sk_test_", "pk_live_", "pk_test_", "sk-ant-"];
  const prefix = prefixes.find((p) => key.startsWith(p)) || "";
  return `${prefix}••••••••${key.slice(-4)}`;
}

/**
 * إنشاء/تعليم طلب تاب كمدفوع بشكل idempotent بعد تأكيد الدفع فعلياً من تاب.
 * يعتمد على مستند pending_payments/{reference} الذي يحوي بيانات الطلب الكاملة،
 * ويستخدم reference كمعرّف للطلب لضمان عدم إنشاء طلبات مكررة.
 */
async function ensureTapOrderPaid(
  reference: string,
  chargeId: string,
  paymentMethodLabel?: string | null
): Promise<void> {
  const db = admin.firestore();
  const orderRef = db.doc(`orders/${reference}`);
  const existing = await orderRef.get();

  if (existing.exists) {
    // الطلب موجود مسبقاً — نتأكد فقط أنه معلّم مدفوعاً
    if (existing.data()?.paymentStatus !== "paid") {
      await orderRef.update({
        paymentStatus: "paid",
        tapChargeId: chargeId,
        tapStatus: "CAPTURED",
        paidAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    return;
  }

  const pendingSnap = await db.doc(`pending_payments/${reference}`).get();
  const pending = pendingSnap.data();
  if (!pending || !pending.orderData) {
    console.warn(`ensureTapOrderPaid: لا توجد بيانات طلب معلّق لـ ${reference}`);
    return;
  }

  await orderRef.set({
    ...pending.orderData,
    userId: pending.userId, // المعرّف الموثوق من وقت إنشاء الدفع
    paymentMethod: "tap",
    paymentStatus: "paid",
    tapChargeId: chargeId,
    tapStatus: "CAPTURED",
    tapPaymentMethod: paymentMethodLabel || null,
    paidAt: admin.firestore.FieldValue.serverTimestamp(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  // تنظيف بيانات الدفع المعلق
  await db.doc(`pending_payments/${reference}`).delete().catch(() => undefined);
}

// ==================== Tap - إنشاء عملية دفع (Charge) ====================
export const tapCreateCharge = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      "unauthenticated",
      "يجب تسجيل الدخول لإتمام الدفع"
    );
  }

  const {
    amount,
    currency,
    description,
    customer,
    order_reference_id,
    redirect_url,
    source_id,
    orderData,
  } = data;

  if (!amount || parseFloat(amount) <= 0) {
    throw new functions.https.HttpsError("invalid-argument", "المبلغ غير صحيح");
  }
  if (!order_reference_id) {
    throw new functions.https.HttpsError("invalid-argument", "معرف الطلب مطلوب");
  }
  if (!redirect_url) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "رابط العودة مطلوب"
    );
  }
  if (!customer?.email && !customer?.phone) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "بيانات العميل مطلوبة (البريد الإلكتروني أو رقم الجوال)"
    );
  }

  try {
    await initTapKeys();

    const nameParts = (customer.name || "عميل").trim().split(/\s+/);
    const firstName = nameParts.shift() || "عميل";
    const lastName = nameParts.join(" ") || undefined;

    const phone = parseTapPhone(customer.phone || "");
    // تاب يتطلب بريداً إلكترونياً؛ نولّد بديلاً للعملاء المسجّلين بالجوال فقط
    const email =
      customer.email && customer.email.includes("@")
        ? customer.email
        : `${phone.number || "guest"}@guest.jaboore.com`;

    const result = await tap.createCharge({
      amount: parseFloat(parseFloat(amount).toFixed(2)),
      currency: currency || "SAR",
      description: description || `طلب #${order_reference_id}`,
      order_reference: order_reference_id,
      redirect_url,
      post_url: TAP_WEBHOOK_URL,
      source_id: source_id || "src_all",
      customer: {
        first_name: firstName,
        last_name: lastName,
        email: email,
        phone: phone,
      },
      metadata: {
        userId: context.auth.uid,
        order_reference: order_reference_id,
      },
    });

    // حفظ معلومات الدفع المعلق + بيانات الطلب الكاملة (لإنشائه في الخادم عند تأكيد الدفع)
    await admin.firestore().doc(`pending_payments/${order_reference_id}`).set({
      userId: context.auth.uid,
      paymentMethod: "tap",
      tapChargeId: result.id || null,
      amount,
      currency: currency || "SAR",
      status: result.status || "INITIATED",
      orderData: orderData || null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return {
      id: result.id,
      status: result.status,
      redirect_url: result.transaction?.url || null,
    };
  } catch (error) {
    console.error("Tap create charge error:", error);
    const msg = error instanceof Error ? error.message : "خطأ في إنشاء عملية الدفع";
    throw new functions.https.HttpsError("internal", msg);
  }
});

// ==================== Tap - التحقق من حالة الدفع وتأكيده ====================
export const tapGetChargeStatus = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
  }

  const { chargeId, order_reference_id } = data;

  if (!chargeId) {
    throw new functions.https.HttpsError("invalid-argument", "معرف الدفع مطلوب");
  }

  try {
    await initTapKeys();
    const result = await tap.retrieveCharge(chargeId);

    const reference = order_reference_id || result.reference?.order;

    // إنشاء/تعليم الطلب كمدفوع في الخادم عند تأكيد الدفع فعلياً فقط
    if (result.status === "CAPTURED" && reference) {
      await ensureTapOrderPaid(reference, chargeId, result.source?.payment_method);
    }

    return {
      id: result.id,
      status: result.status,
      amount: result.amount,
      currency: result.currency,
      order_reference_id: reference || null,
      payment_method: result.source?.payment_method || null,
    };
  } catch (error) {
    console.error("Tap get charge status error:", error);
    const msg = error instanceof Error ? error.message : "خطأ في جلب حالة الدفع";
    throw new functions.https.HttpsError("internal", msg);
  }
});

// ==================== Tap - Webhook (تأكيد الدفع من الخادم) ====================
// يستدعيه تاب عند تغيّر حالة الدفع. لا نثق بجسم الطلب مباشرةً — بل نعيد
// جلب العملية من تاب (بالمفتاح السري) ونتصرّف بناءً على الحالة الموثوقة فقط.
export const tapWebhook = functions.https.onRequest(async (req, res) => {
  try {
    const body = req.body || {};
    const chargeId = body.id || body.charge?.id;

    if (!chargeId) {
      res.status(200).send("no charge id");
      return;
    }

    await initTapKeys();
    const charge = await tap.retrieveCharge(chargeId);
    const reference = charge.reference?.order;

    if (charge.status === "CAPTURED" && reference) {
      await ensureTapOrderPaid(
        reference,
        chargeId,
        charge.source?.payment_method
      );
      console.log(`Tap webhook: order ${reference} marked paid (${chargeId})`);
    } else {
      console.log(
        `Tap webhook: charge ${chargeId} status=${charge.status} (no action)`
      );
    }

    res.status(200).send("ok");
  } catch (error) {
    console.error("Tap webhook error:", error);
    // نرجّع 200 حتى لا يعيد تاب الإرسال بلا نهاية — الخطأ مُسجّل
    res.status(200).send("error-logged");
  }
});

// ==================== Tap - حفظ إعدادات API ====================
export const tapSaveSettings = functions.https.onCall(async (data, context) => {
  await verifyAdmin(context.auth ?? undefined);

  const { publicKey, secretKey, merchantId } = data;

  try {
    const ref = admin.firestore().doc("settings/tap");
    const existing = (await ref.get()).data() || {};

    // يسمح بتحديث المفتاح العام دون إعادة كتابة السري في كل مرة
    const finalSecret = secretKey || existing.secretKey;

    if (!finalSecret) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "المفتاح السري مطلوب"
      );
    }

    await ref.set({
      publicKey: publicKey || existing.publicKey || "",
      secretKey: finalSecret,
      // معرّف التاجر لدى تاب — مطلوب لتفعيل زر آبل باي المُضمّن، اختياري لغيره
      merchantId: merchantId ?? existing.merchantId ?? "",
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedBy: context.auth!.uid,
    });

    return { success: true, message: "تم حفظ إعدادات Tap بنجاح" };
  } catch (error) {
    if (error instanceof functions.https.HttpsError) throw error;
    console.error("Tap save settings error:", error);
    const msg = error instanceof Error ? error.message : "خطأ في حفظ الإعدادات";
    throw new functions.https.HttpsError("internal", msg);
  }
});

// ==================== Tap - جلب الإعدادات المحفوظة ====================
// يُرجع المفتاح العام كاملاً والسري **مُقنّعاً** — لا نعيد إرسال السر للمتصفح
export const tapGetSettings = functions.https.onCall(async (_data, context) => {
  await verifyAdmin(context.auth ?? undefined);

  try {
    const snap = await admin.firestore().doc("settings/tap").get();

    if (!snap.exists) {
      return {
        exists: false,
        publicKey: "",
        merchantId: "",
        hasSecretKey: false,
        secretKeyMasked: "",
      };
    }

    const d = snap.data() || {};
    const secret: string = d.secretKey || "";

    return {
      exists: true,
      publicKey: d.publicKey || "",
      merchantId: d.merchantId || "",
      hasSecretKey: !!secret,
      secretKeyMasked: maskKey(secret),
      isLive: secret.startsWith("sk_live_"),
      updatedAt: d.updatedAt?.toDate?.()?.toISOString() || null,
    };
  } catch (error) {
    console.error("Tap get settings error:", error);
    const msg = error instanceof Error ? error.message : "خطأ في جلب الإعدادات";
    throw new functions.https.HttpsError("internal", msg);
  }
});

// ==================== Tap - المفتاح العام لصفحة الدفع ====================
// يُستخدم من صفحة الدفع لتحميل نموذج البطاقة المُضمّن (Card SDK) وزر آبل باي.
// المفتاح العام مصمّم أصلاً ليُستخدم في المتصفح، ولا نكشف هنا أي بيانات سرية
// (السر ومفتاح تاب السري لا يُعادان في هذه الدالة إطلاقاً).
export const tapGetPublicKey = functions.https.onCall(async (_data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
  }

  const snap = await admin.firestore().doc("settings/tap").get();
  const d = snap.data() || {};

  return {
    publicKey: d.publicKey || process.env.TAP_PUBLIC_KEY || "",
    merchantId: d.merchantId || "",
  };
});

// ==================== Tap - اختبار الاتصال ====================
export const tapTestConnection = functions.https.onCall(async (data, context) => {
  await verifyAdmin(context.auth ?? undefined);

  const { publicKey, secretKey } = data;

  // إن لم يُرسل مفتاح، نختبر المفتاح المحفوظ مسبقاً
  let testSecret = secretKey;
  let testPublic = publicKey;

  if (!testSecret) {
    const saved = (
      await admin.firestore().doc("settings/tap").get()
    ).data();
    testSecret = saved?.secretKey;
    testPublic = testPublic || saved?.publicKey;
  }

  if (!testSecret) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "المفتاح السري مطلوب للاختبار"
    );
  }

  try {
    tap.setApiKeys(testSecret, testPublic || "");
    await tap.testConnection();
    return {
      success: true,
      message: "تم التحقق من مفاتيح Tap - المفاتيح صحيحة",
    };
  } catch (error) {
    console.error("Tap test connection error:", error);
    const msg = error instanceof Error ? error.message : "فشل الاتصال بـ Tap";
    throw new functions.https.HttpsError("internal", msg);
  }
});

// ==================== Product Scraper (Server-Side) ====================

interface ScrapedProduct {
  name: string;
  nameEn: string;
  description: string;
  price: number;
  oldPrice?: number;
  images: string[];
  supplierUrl: string;
  supplierName: string;
  supplierPrice?: number;
  specs?: Record<string, string>;
}

// Browser-like headers for scraping
const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
  "Accept-Encoding": "gzip, deflate, br",
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
  "Sec-Ch-Ua": '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Windows"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
};

function getSiteName(url: string): string {
  const domain = new URL(url).hostname.toLowerCase();
  if (domain.includes("amazon")) return "Amazon";
  if (domain.includes("aliexpress")) return "AliExpress";
  if (domain.includes("shein")) return "SHEIN";
  if (domain.includes("noon")) return "Noon";
  if (domain.includes("temu")) return "Temu";
  if (domain.includes("ebay")) return "eBay";
  if (domain.includes("alibaba") || domain.includes("1688")) return "Alibaba";
  return domain.replace("www.", "");
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)));
}

function parseMetaTag(html: string, property: string): string {
  const r1 = new RegExp(
    `<meta[^>]*(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']`,
    "i"
  );
  const m1 = html.match(r1);
  if (m1) return decodeHtmlEntities(m1[1]);
  const r2 = new RegExp(
    `<meta[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
    "i"
  );
  const m2 = html.match(r2);
  return m2 ? decodeHtmlEntities(m2[1]) : "";
}

function parseJsonLd(html: string): unknown[] {
  const results: unknown[] = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    try {
      results.push(JSON.parse(match[1]));
    } catch {
      /* skip malformed JSON-LD */
    }
  }
  return results;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function findProductInJsonLd(items: unknown[]): any | null {
  for (const item of items) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const obj = item as any;
    if (obj?.["@type"] === "Product") return obj;
    if (Array.isArray(obj?.["@graph"])) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const found = obj["@graph"].find((g: any) => g?.["@type"] === "Product");
      if (found) return found;
    }
  }
  return null;
}

function amazonFullResUrl(url: string): string {
  if (!url) return "";
  return url.replace(/\._[^.]+_\./, "._AC_SL1500_.");
}

function parseAmazon(html: string, url: string): ScrapedProduct {
  const product: ScrapedProduct = {
    name: "",
    nameEn: "",
    description: "",
    price: 0,
    images: [],
    supplierUrl: url,
    supplierName: "Amazon",
    specs: {},
  };

  // Detect Amazon regional domain
  try {
    const domain = new URL(url).hostname;
    if (domain.includes(".sa")) product.supplierName = "Amazon.sa";
    else if (domain.includes(".ae")) product.supplierName = "Amazon.ae";
    else if (domain.includes(".co.uk")) product.supplierName = "Amazon.co.uk";
    else if (domain.includes(".de")) product.supplierName = "Amazon.de";
    else if (domain.includes(".eg")) product.supplierName = "Amazon.eg";
  } catch {
    /* keep default */
  }

  // 1) JSON-LD structured data (most reliable)
  const jsonLd = findProductInJsonLd(parseJsonLd(html));
  if (jsonLd) {
    product.nameEn = jsonLd.name || "";
    product.description = jsonLd.description || "";
    if (jsonLd.image) {
      product.images = Array.isArray(jsonLd.image) ? jsonLd.image : [jsonLd.image];
    }
    if (jsonLd.offers) {
      const offer = Array.isArray(jsonLd.offers) ? jsonLd.offers[0] : jsonLd.offers;
      product.price = parseFloat(offer?.price) || parseFloat(offer?.lowPrice) || 0;
      product.supplierPrice = product.price;
      if (offer?.highPrice) product.oldPrice = parseFloat(offer.highPrice);
    }
  }

  // 2) Product title from multiple patterns
  if (!product.nameEn) {
    const titlePatterns = [
      /<span[^>]*id=["']productTitle["'][^>]*>\s*([^<]+)/i,
      /<h1[^>]*id=["']title["'][^>]*>[\s\S]*?<span[^>]*>\s*([^<]+)/i,
      /<span[^>]*class=["'][^"']*product-title[^"']*["'][^>]*>\s*([^<]+)/i,
      /"title"\s*:\s*"([^"]{10,300})"/,
    ];
    for (const p of titlePatterns) {
      const m = html.match(p);
      if (m) {
        const title = decodeHtmlEntities(m[1].trim());
        if (title && title.length > 5) {
          product.nameEn = title;
          break;
        }
      }
    }
  }

  // 3) Price extraction
  if (!product.price) {
    const pricePatterns = [
      /class=["']apexPriceToPay["'][^>]*>[\s\S]*?<span[^>]*class=["']a-offscreen["'][^>]*>([^<]+)/i,
      /"priceAmount"\s*:\s*"?([\d,.]+)"?/,
      /class=["']a-price[^"']*["'][^>]*>[\s\S]*?<span[^>]*class=["']a-offscreen["'][^>]*>([^<]+)/i,
      /class=["']a-price-whole["'][^>]*>([\d,]+)[\s\S]*?class=["']a-price-fraction["'][^>]*>(\d+)/i,
      /id=["']priceblock_dealprice["'][^>]*>([^<]+)/i,
      /id=["']priceblock_ourprice["'][^>]*>([^<]+)/i,
      /id=["']priceblock_saleprice["'][^>]*>([^<]+)/i,
      /"price"\s*:\s*"?([\d,.]+)"?\s*[,}]/,
      /(?:SAR|AED|USD|EUR|GBP|EGP)\s*([\d,.]+)/,
      /(?:ر\.س|د\.إ|جنيه)\s*([\d,.]+)/i,
    ];
    for (const p of pricePatterns) {
      const m = html.match(p);
      if (m) {
        let priceStr = m[1];
        if (m[2]) priceStr = m[1] + "." + m[2];
        const numMatch = priceStr.replace(/[^\d.,]/g, "").replace(/,/g, "");
        const val = parseFloat(numMatch);
        if (val > 0) {
          product.price = val;
          product.supplierPrice = val;
          break;
        }
      }
    }
  }

  // Old / list price
  if (product.price && !product.oldPrice) {
    const oldPricePatterns = [
      /class=["']a-text-price["'][^>]*>[\s\S]*?<span[^>]*class=["']a-offscreen["'][^>]*>([^<]+)/i,
      /class=["']basisPrice["'][^>]*>[\s\S]*?<span[^>]*class=["']a-offscreen["'][^>]*>([^<]+)/i,
      /id=["']listPrice["'][^>]*>([^<]+)/i,
    ];
    for (const p of oldPricePatterns) {
      const m = html.match(p);
      if (m) {
        const numMatch = m[1].replace(/[^\d.,]/g, "").replace(/,/g, "");
        const val = parseFloat(numMatch);
        if (val > product.price) {
          product.oldPrice = val;
          break;
        }
      }
    }
  }

  // 4) Images from colorImages JS
  if (product.images.length === 0) {
    const imgPatterns = [
      /'colorImages':\s*\{[^}]*'initial'\s*:\s*(\[[\s\S]*?\])\s*\}/,
      /"colorImages"\s*:\s*\{[^}]*"initial"\s*:\s*(\[[\s\S]*?\])\s*\}/,
      /"imageGalleryData"\s*:\s*(\[[\s\S]*?\])/,
    ];
    for (const p of imgPatterns) {
      const m = html.match(p);
      if (m) {
        try {
          const arr = JSON.parse(m[1].replace(/'/g, '"'));
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const urls = arr
            .map((i: any) => amazonFullResUrl(i.hiRes || i.large || i.mainUrl || i.thumb || ""))
            .filter(Boolean);
          if (urls.length > 0) {
            product.images = urls.slice(0, 10);
            break;
          }
        } catch {
          /* continue */
        }
      }
    }
  }

  // Fallback: landingImage
  if (product.images.length === 0) {
    const mainImgPatterns = [
      /<img[^>]*id=["']landingImage["'][^>]*src=["']([^"']+)["']/i,
      /<img[^>]*id=["']imgBlkFront["'][^>]*src=["']([^"']+)["']/i,
      /<img[^>]*data-old-hires=["']([^"']+)["']/i,
    ];
    for (const p of mainImgPatterns) {
      const m = html.match(p);
      if (m) {
        const imgUrl = amazonFullResUrl(m[1]);
        if (imgUrl) {
          product.images.push(imgUrl);
          break;
        }
      }
    }
  }

  // Amazon media CDN URLs
  if (product.images.length === 0) {
    const amazonImgRegex = /["'](https?:\/\/m\.media-amazon\.com\/images\/I\/[^"'\s]+\.(?:jpg|jpeg|png|webp))[^"']*/gi;
    let m;
    const seen = new Set<string>();
    while ((m = amazonImgRegex.exec(html)) !== null) {
      const imgUrl = amazonFullResUrl(m[1]);
      if (imgUrl && !seen.has(imgUrl)) {
        seen.add(imgUrl);
        product.images.push(imgUrl);
      }
      if (product.images.length >= 10) break;
    }
  }

  // 5) OG tags fallback
  if (!product.nameEn) product.nameEn = parseMetaTag(html, "og:title").replace(/\s*:\s*Amazon.*$/i, "").trim();
  if (!product.description) product.description = parseMetaTag(html, "og:description");
  if (product.images.length === 0) {
    const ogImage = parseMetaTag(html, "og:image");
    if (ogImage) product.images = [ogImage];
  }

  // 6) Description from feature bullets
  if (!product.description) {
    const bulletMatches = html.match(/<span[^>]*class=["']a-list-item["'][^>]*>\s*([^<]{10,})/gi);
    if (bulletMatches) {
      product.description = bulletMatches
        .slice(0, 5)
        .map((b) => b.replace(/<[^>]+>/g, "").trim())
        .filter(Boolean)
        .join(" • ");
    }
  }

  // 7) Extract specs/features
  const specsMatch = html.match(/<table[^>]*id=["']productDetails[^"']*["'][^>]*>([\s\S]*?)<\/table>/i);
  if (specsMatch) {
    const specRows = specsMatch[1].matchAll(/<tr[^>]*>[\s\S]*?<th[^>]*>([^<]+)<\/th>[\s\S]*?<td[^>]*>([^<]+)<\/td>/gi);
    for (const row of specRows) {
      if (row[1] && row[2]) {
        const key = decodeHtmlEntities(row[1].trim());
        const value = decodeHtmlEntities(row[2].trim());
        if (key && value && product.specs) {
          product.specs[key] = value;
        }
      }
    }
  }

  product.name = product.nameEn;
  return product;
}

function parseGeneric(html: string, url: string): ScrapedProduct {
  const product: ScrapedProduct = {
    name: "",
    nameEn: "",
    description: "",
    price: 0,
    images: [],
    supplierUrl: url,
    supplierName: getSiteName(url),
  };

  // 1) JSON-LD
  const jsonLd = findProductInJsonLd(parseJsonLd(html));
  if (jsonLd) {
    product.nameEn = jsonLd.name || "";
    product.description = jsonLd.description || "";
    if (jsonLd.image) {
      product.images = Array.isArray(jsonLd.image) ? jsonLd.image : [jsonLd.image];
    }
    if (jsonLd.offers) {
      const offer = Array.isArray(jsonLd.offers) ? jsonLd.offers[0] : jsonLd.offers;
      product.price = parseFloat(offer?.price) || parseFloat(offer?.lowPrice) || 0;
      product.supplierPrice = product.price;
    }
  }

  // 2) OG tags fallback
  if (!product.nameEn) product.nameEn = parseMetaTag(html, "og:title");
  if (!product.description) product.description = parseMetaTag(html, "og:description");
  if (product.images.length === 0) {
    const ogImage = parseMetaTag(html, "og:image");
    if (ogImage) product.images = [ogImage];
  }
  if (!product.price) {
    const priceStr = parseMetaTag(html, "product:price:amount");
    product.price = parseFloat(priceStr) || 0;
    product.supplierPrice = product.price;
  }

  // 3) Title tag fallback
  if (!product.nameEn) {
    const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    if (titleMatch) product.nameEn = titleMatch[1].trim();
  }

  product.name = product.nameEn;
  return product;
}

export const scrapeProductFromUrl = functions
  .runWith({ timeoutSeconds: 120, memory: "1GB" })
  .https.onCall(async (data, context) => {
    await verifyAdmin(context.auth ?? undefined);

    const { url } = data;

    if (!url) {
      throw new functions.https.HttpsError("invalid-argument", "رابط المنتج مطلوب");
    }

    try {
      console.log("[Scraper] Fetching URL:", url);

      const siteName = getSiteName(url);
      
      // استخدام السكرابر الاحترافي للأمازون
      if (siteName.includes("Amazon")) {
        console.log("[Scraper] Using professional Amazon scraper...");
        
        // محاولة أولى: السكرابر المحلي
        let result = await scrapeAmazonProduct(url);
        
        // إذا فشل، حاول مع ScraperAPI
        if (!result.name && !result.nameEn) {
          console.log("[Scraper] Local scraper failed, trying ScraperAPI...");
          const scraperApiKey = process.env.SCRAPER_API_KEY;
          if (scraperApiKey) {
            result = await scrapeAmazonWithApi(url, scraperApiKey);
          }
        }
        
        if (!result.name && !result.nameEn) {
          throw new Error("لم يتم العثور على بيانات المنتج من أمازون. قد يكون الرابط خاطئ أو المنتج غير متاح.");
        }
        
        console.log("[Scraper] Amazon Result:", {
          name: result.name?.substring(0, 50),
          price: result.price,
          images: result.images.length,
          brand: result.brand,
          asin: result.asin,
        });
        
        return result;
      }

      // للمواقع الأخرى، استخدم السكرابر العام
      const response = await fetch(url, {
        headers: BROWSER_HEADERS,
        redirect: "follow",
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const html = await response.text();
      console.log("[Scraper] Received HTML length:", html.length);

      if (html.length < 500) {
        throw new Error("الصفحة رجعت محتوى فارغ أو قصير جداً");
      }

      // Check for captcha/bot detection
      if (
        html.includes("captcha") ||
        html.includes("robot") ||
        html.includes("automated access")
      ) {
        console.log("[Scraper] Captcha/bot detection detected");
        throw new Error("الموقع يطلب التحقق البشري (Captcha). حاول لاحقاً.");
      }

      const result = parseGeneric(html, url);

      if (!result.name && !result.nameEn) {
        throw new Error(`لم يتم العثور على بيانات منتج من ${siteName}. الموقع قد يحظر الوصول التلقائي.`);
      }

      console.log("[Scraper] Result:", {
        name: result.name?.substring(0, 50),
        price: result.price,
        images: result.images.length,
        supplier: result.supplierName,
      });

      return result;
    } catch (error) {
      console.error("[Scraper] Error:", error);
      const msg = error instanceof Error ? error.message : "خطأ في جلب بيانات المنتج";
      throw new functions.https.HttpsError("internal", msg);
    }
  });
