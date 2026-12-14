import * as admin from "firebase-admin";

/**
 * «كمية غير محدودة» — منتجٌ لا يتتبّع مورّده مخزونه (زد يصدّره `infinite`،
 * وووكومرس `manage_stock: false`). يُخزَّن في `products.stock` رقماً كبيراً لا صفراً،
 * لأن الصفر يعطّل «أضف للسلة».
 *
 * يجب أن يطابق `UNLIMITED_STOCK` في src/utils/stock.ts: الدوال لا تستورد من src/،
 * والواجهة تعرض ما بلغ هذا الحدّ «متوفر» بلا عدد.
 */
export const UNLIMITED_STOCK = 999;

/**
 * ما بلغ الحدّ لا يُخصم منه عند البيع: كان ٩٩٩ يصير ٩٩٨ فيظهر عدده للعميل
 * ويُنسخ للمورد، وبعد ٩٩٩ بيعة يبلغ الصفر فيتوقف البيع. الإرجاع والإلغاء
 * يزيدانه (١٠٠٠ فأكثر) ويبقى غير محدود.
 */
export const isUnlimitedStock = (stock: unknown): boolean =>
  Number(stock) >= UNLIMITED_STOCK;

export interface StockDecrementResult {
  decremented: string[];
  unlimited: string[];
  missing: string[];
  /** خُصم مخزون هذا الطلب من قبل (إعادة تشغيل المشغّل أو المعاملة) فلم يُخصم ثانيةً */
  already: boolean;
}

/**
 * معرّف مستندٍ يقبله Firestore: `items[]` في طلبٍ أنشأه العميل لا تتحقق منه القواعد،
 * ومعرّفٌ مثل `__x__` أو `..` يُرفض من الخادم (INVALID_ARGUMENT) فتفشل القراءة كلها
 * ولا يُخصم شيءٌ من بقية الطلب.
 */
const validDocId = (id: string): boolean =>
  id.length > 0 &&
  !id.includes("/") &&
  id !== "." &&
  id !== ".." &&
  !/^__.*__$/.test(id) &&
  Buffer.byteLength(id, "utf8") <= 1500;

/**
 * يخصم كميات طلبٍ جديد من مخزون منتجاته (`onOrderCreated`) — مرةً واحدة لكل طلب.
 *
 * - أسطر المنتج الواحد (خيارات مختلفة) تُجمع وتُخصم مرةً واحدة بمجموعها.
 * - منتجٌ غير محدود (`isUnlimitedStock`) لا يُخصم منه، ومنتجٌ محذوف أو معرّفٌ لا يصلح
 *   يُتخطّى وحده — كان `batch.update` على مستندٍ غير موجود يُفشل الدفعة كلها.
 * - **مرةً واحدة**: مشغّلات v1 تُسلَّم مرةً على الأقل، والمعاملة يُعاد جسمها إن نجح الحفظ
 *   وضاع ردّه، فكان الطلب نفسه يُخصم مرتين. يُكتب `stockDecrements/{orderId}` في
 *   المعاملة نفسها التي تخصم، ومن وجده لا يخصم. (مجموعةٌ بلا قاعدة: الخادم وحده يصلها.)
 * - المنتجات تُقرأ خارج المعاملة، وفيها زيادةٌ سالبة بلا قراءة: قراءتها داخلها كانت
 *   تُقفلها، فتتعارض طلباتٌ متزامنة على منتجٍ واحد وتُجهض بعضها حتى تنفد المحاولات
 *   فلا يُخصم شيء. منتجٌ حُذف بين القراءة والحفظ يُفشل الحفظ (NOT_FOUND) فتُعاد
 *   القراءة مرةً.
 * - مخزون الخيار (`variants[].stock`) لا يُمسّ، كما كان.
 */
export async function decrementOrderStock(
  db: admin.firestore.Firestore,
  items: unknown,
  orderId: string,
): Promise<StockDecrementResult> {
  const wanted = new Map<string, number>();
  for (const item of Array.isArray(items) ? items : []) {
    const line = (item || {}) as { productId?: unknown; quantity?: unknown };
    const productId = typeof line.productId === "string" ? line.productId : String(line.productId ?? "");
    const quantity = Number(line.quantity);
    if (!validDocId(productId) || !Number.isFinite(quantity) || quantity <= 0) continue;
    wanted.set(productId, (wanted.get(productId) || 0) + quantity);
  }

  const empty = (): StockDecrementResult => ({ decremented: [], unlimited: [], missing: [], already: false });
  if (wanted.size === 0 || !validDocId(String(orderId || ""))) return empty();

  const ids = [...wanted.keys()];
  const refs = ids.map((id) => db.collection("products").doc(id));
  const marker = db.collection("stockDecrements").doc(String(orderId));

  for (let attempt = 0; ; attempt++) {
    const plan = empty();
    const snaps = await db.getAll(...refs);
    snaps.forEach((snap, i) => {
      const id = ids[i];
      if (!snap.exists) plan.missing.push(id);
      else if (isUnlimitedStock(snap.get("stock"))) plan.unlimited.push(id);
      else plan.decremented.push(id);
    });

    try {
      return await db.runTransaction(async (tx) => {
        if ((await tx.get(marker)).exists) {
          return { ...empty(), already: true };
        }
        for (const id of plan.decremented) {
          tx.update(db.collection("products").doc(id), {
            stock: admin.firestore.FieldValue.increment(-(wanted.get(id) || 0)),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
        tx.create(marker, {
          orderId: String(orderId),
          items: plan.decremented.map((id) => ({ productId: id, quantity: wanted.get(id) || 0 })),
          at: admin.firestore.FieldValue.serverTimestamp(),
        });
        return plan;
      });
    } catch (error) {
      // NOT_FOUND: منتجٌ حُذف بعد القراءة — تُعاد القراءة مرةً بلا هذا المنتج
      const code = (error as { code?: unknown })?.code;
      if (attempt === 0 && (code === 5 || code === "not-found")) continue;
      throw error;
    }
  }
}
