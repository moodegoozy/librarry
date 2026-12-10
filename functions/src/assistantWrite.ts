import * as admin from "firebase-admin";
import * as functions from "firebase-functions";
import { clampInt, cut, normalizeArabic, safeId } from "./assistantHelpers";

/**
 * أدوات التعديل.
 *
 * البوابة ليست على الحجم بل على قابلية الرجوع: كل أداة هنا تعدّل مستند
 * منتج واحداً في حقول نصية أو ترتيب صور، وتحفظ نسخة «قبل» في
 * assistantActions فيرجع التعديل بضغطة واحدة.
 *
 * ما لا توجد له أداة بتاتاً — وهذا مقصود، لا نقص:
 *  • السعر والسعر القديم: خطأ صفر واحد يبيع المتجر بالخطأ، والتصحيح
 *    لا يسترد طلباً وصل بسعر غلط. تُعدّل من /dashboard/products.
 *  • المخزون: يملكه الخادم (onOrderCreated ينقصه، ومرايا المورد
 *    وCJ تزامنه) وأي كتابة هنا تصارع تلك المشغّلات.
 *  • الطلبات والمستحقات والتسويات والإعدادات والمستخدمون: مال وصلاحيات.
 *  • التعديل الجماعي: يمر على وظيفة دفعات بمراجعة قبل/بعد، لا على محادثة.
 */

const db = () => admin.firestore();

/** الحقول الوحيدة التي يجوز لأي أداة أن تكتبها في products */
const WRITABLE_PRODUCT_FIELDS = [
  "name",
  "nameEn",
  "description",
  "category",
  "subcategory",
  "shipsToSA",
  "shipsToSAReason",
  "images",
  "needsTranslation",
];

type Dict = Record<string, unknown>;

export interface WriteContext {
  uid: string;
  conversationId: string;
  opId: string;
}

const assertWritable = (fields: string[]): void => {
  for (const f of fields) {
    if (WRITABLE_PRODUCT_FIELDS.indexOf(f) < 0) {
      throw new functions.https.HttpsError(
        "permission-denied",
        `الحقل ${f} غير مسموح للمساعد بتعديله`,
      );
    }
  }
};

/** يمنع تطبيق نفس نداء الأداة مرتين لو أُعيدت الحلقة */
const alreadyApplied = async (opId: string): Promise<Dict | null> => {
  const snap = await db()
    .collection("assistantActions")
    .where("opId", "==", opId)
    .limit(1)
    .get();

  if (snap.empty) return null;

  return { actionId: snap.docs[0].id, repeated: true };
};

/**
 * الكتابة الوحيدة في هذا الملف: تقرأ المستند، تبني «قبل» من الحقول
 * الملموسة وحدها، تكتب، ثم تسجّل الأثر.
 */
const applyProductChange = async (
  productId: string,
  patch: Dict,
  summary: string,
  ctx: WriteContext,
): Promise<Dict> => {
  const fields = Object.keys(patch);
  assertWritable(fields);

  const repeated = await alreadyApplied(ctx.opId);
  if (repeated) return { ok: true, ...repeated, summary };

  const ref = db().doc(`products/${productId}`);
  const snap = await ref.get();
  const current = snap.data() as Dict | undefined;

  if (!current) {
    throw new functions.https.HttpsError("not-found", "المنتج غير موجود");
  }

  const before: Dict = {};
  for (const f of fields) {
    before[f] = current[f] === undefined ? null : current[f];
  }

  await ref.update({
    ...patch,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  const action = await db()
    .collection("assistantActions")
    .add({
      opId: ctx.opId,
      conversationId: ctx.conversationId,
      uid: ctx.uid,
      collection: "products",
      docId: productId,
      productName: cut(current.name || current.nameEn, 90),
      summary,
      before,
      after: patch,
      undone: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

  return {
    ok: true,
    actionId: action.id,
    productId,
    summary,
    changed: fields,
    undoHint: "للرجوع: undo_change بمعرّف الأثر",
  };
};

export const updateProductText = async (
  args: Dict,
  ctx: WriteContext,
): Promise<Dict> => {
  const productId = safeId(args.product_id, "معرّف المنتج");
  const patch: Dict = {};
  const parts: string[] = [];

  if (args.name !== undefined) {
    const name = cut(args.name, 120);
    if (name.length < 3) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "الاسم قصير جداً",
      );
    }
    patch.name = name;
    parts.push("الاسم");
    // الاسم الجديد عربي ⇒ لم يبقَ ما يُترجم
    if (/[؀-ۿ]/.test(name)) patch.needsTranslation = false;
  }

  if (args.name_en !== undefined) {
    patch.nameEn = cut(args.name_en, 120);
    parts.push("الاسم الإنجليزي");
  }

  if (args.description !== undefined) {
    patch.description = cut(args.description, 1200);
    parts.push("الوصف");
  }

  if (parts.length === 0) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "لا يوجد حقل لتعديله",
    );
  }

  return applyProductChange(
    productId,
    patch,
    `تعديل ${parts.join(" و")}`,
    ctx,
  );
};

export const setProductCategory = async (
  args: Dict,
  ctx: WriteContext,
): Promise<Dict> => {
  const productId = safeId(args.product_id, "معرّف المنتج");
  const categoryId = safeId(args.category_id, "معرّف التصنيف");

  const catSnap = await db().doc(`categories/${categoryId}`).get();
  const cat = catSnap.data() as Dict | undefined;

  if (!cat) {
    throw new functions.https.HttpsError(
      "not-found",
      "التصنيف غير موجود — المساعد لا ينشئ تصنيفات",
    );
  }

  // تصنيف رقمي يُسقط الشحن عن السلة كلها، فنقله خطأً يمنح شحناً مجانياً
  if (cat.noShipping === true && args.confirm_digital !== true) {
    throw new functions.https.HttpsError(
      "failed-precondition",
      `«${cut(cat.name, 40)}» تصنيف رقمي يُلغي الشحن — أكّد النقل صراحة`,
    );
  }

  const patch: Dict = { category: categoryId };

  if (args.subcategory !== undefined) {
    const sub = cut(args.subcategory, 60);
    const subs = Array.isArray(cat.subcategories) ? cat.subcategories : [];
    const known = subs.map((s) => normalizeArabic(s));

    if (sub && known.indexOf(normalizeArabic(sub)) < 0) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "التصنيف الفرعي غير موجود في هذا التصنيف",
      );
    }

    patch.subcategory = sub;
  }

  return applyProductChange(
    productId,
    patch,
    `نقل إلى تصنيف «${cut(cat.name, 40)}»`,
    ctx,
  );
};

export const setProductVisibility = async (
  args: Dict,
  ctx: WriteContext,
): Promise<Dict> => {
  const productId = safeId(args.product_id, "معرّف المنتج");

  if (typeof args.visible !== "boolean") {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "visible يجب أن يكون true أو false",
    );
  }

  const visible = args.visible === true;

  return applyProductChange(
    productId,
    {
      shipsToSA: visible,
      shipsToSAReason: visible ? "" : cut(args.reason, 120) || "إخفاء يدوي",
    },
    visible ? "إظهار المنتج في المتجر" : "إخفاء المنتج من المتجر",
    ctx,
  );
};

const readImages = async (productId: string): Promise<string[]> => {
  const snap = await db().doc(`products/${productId}`).get();
  const d = snap.data() as Dict | undefined;

  if (!d) {
    throw new functions.https.HttpsError("not-found", "المنتج غير موجود");
  }

  return (Array.isArray(d.images) ? d.images : []).map((v) => String(v));
};

export const setMainImage = async (
  args: Dict,
  ctx: WriteContext,
): Promise<Dict> => {
  const productId = safeId(args.product_id, "معرّف المنتج");
  const images = await readImages(productId);

  // لا clampInt هنا: وظيفته حدود الصفحات والأعداد. قصْر رقم صورة خارج
  // النطاق إلى آخر صورة يرفع صورة لم يطلبها أحد ويبلّغ بنجاح كاذب
  // ("جعل الصورة رقم ٥ رئيسية" لطلب كان على رقم ٩٩).
  //
  // والفحص على النوع قبل التحويل لا بعده: Number(null) وNumber("")
  // وNumber(false) كلها صفر، فيُقال للمالك "الصورة مرتبة أصلاً" عن طلب
  // لم يُفهم أصلاً، وNumber(true) واحد فتُرفع الصورة الثانية بلا سبب.
  const raw = args.image_index;
  const index =
    typeof raw === "number" && Number.isInteger(raw)
      ? raw
      : typeof raw === "string" && /^\d{1,3}$/.test(raw)
        ? Number(raw)
        : -1;

  if (index < 0) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "رقم الصورة مطلوب عدداً صحيحاً يبدأ من صفر",
    );
  }

  if (images.length < 2) {
    throw new functions.https.HttpsError(
      "failed-precondition",
      "المنتج لا يملك صوراً كافية لإعادة الترتيب",
    );
  }

  if (index < 0 || index >= images.length) {
    throw new functions.https.HttpsError("invalid-argument", "رقم صورة خارج النطاق");
  }

  if (index === 0) {
    return { ok: true, productId, summary: "الصورة مرتبة أصلاً", changed: [] };
  }

  const next = images.slice();
  const picked = next.splice(index, 1)[0];
  next.unshift(picked);

  return applyProductChange(
    productId,
    { images: next },
    `جعل الصورة رقم ${index + 1} رئيسية`,
    ctx,
  );
};

export const removeProductImages = async (
  args: Dict,
  ctx: WriteContext,
): Promise<Dict> => {
  const productId = safeId(args.product_id, "معرّف المنتج");
  const images = await readImages(productId);
  const raw = Array.isArray(args.image_indexes) ? args.image_indexes : [];

  const drop = new Set<number>();
  for (const v of raw.slice(0, 20)) {
    const i = Math.floor(Number(v));
    if (isFinite(i) && i >= 0 && i < images.length) drop.add(i);
  }

  if (drop.size === 0) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "لم تُحدَّد صور صالحة للحذف",
    );
  }

  const next = images.filter((_, i) => !drop.has(i));

  // منتج بلا صور يظهر بالصورة البديلة ويُخفي ما كان — نرفض الإفراغ
  if (next.length === 0) {
    throw new functions.https.HttpsError(
      "failed-precondition",
      "لا يمكن حذف كل الصور — أضف صورة صالحة أولاً أو اخفِ المنتج",
    );
  }

  return applyProductChange(
    productId,
    { images: next },
    `حذف ${drop.size} صورة`,
    ctx,
  );
};

export const undoChange = async (args: Dict): Promise<Dict> => {
  const actionId = safeId(args.action_id, "معرّف الأثر");
  const ref = db().doc(`assistantActions/${actionId}`);

  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const action = snap.data() as Dict | undefined;

    if (!action) {
      throw new functions.https.HttpsError("not-found", "الأثر غير موجود");
    }

    if (action.undone === true) {
      return { ok: true, alreadyUndone: true, actionId };
    }

    if (action.collection !== "products") {
      throw new functions.https.HttpsError(
        "failed-precondition",
        "لا يمكن التراجع عن هذا الأثر",
      );
    }

    const before = (action.before || {}) as Dict;
    const fields = Object.keys(before);
    assertWritable(fields);

    const restore: Dict = {};
    for (const f of fields) {
      restore[f] =
        before[f] === null ? admin.firestore.FieldValue.delete() : before[f];
    }

    tx.update(db().doc(`products/${String(action.docId)}`), {
      ...restore,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    tx.update(ref, {
      undone: true,
      undoneAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return {
      ok: true,
      actionId,
      productId: String(action.docId),
      restored: fields,
      summary: `تم التراجع عن: ${cut(action.summary, 80)}`,
    };
  });
};

export const listRecentActions = async (args: Dict): Promise<Dict> => {
  const limit = clampInt(args.limit, 10, 1, 25);

  const snap = await db()
    .collection("assistantActions")
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();

  return {
    actions: snap.docs.map((doc) => {
      const d = doc.data() as Dict;
      return {
        actionId: doc.id,
        productId: String(d.docId || ""),
        productName: cut(d.productName, 90),
        summary: cut(d.summary, 90),
        undone: d.undone === true,
        at: d.createdAt && (d.createdAt as { toDate?: () => Date }).toDate
          ? (d.createdAt as { toDate: () => Date }).toDate().toISOString()
          : null,
      };
    }),
  };
};
