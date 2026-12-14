"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.isUnlimitedStock = exports.UNLIMITED_STOCK = void 0;
exports.decrementOrderStock = decrementOrderStock;
const admin = __importStar(require("firebase-admin"));
/**
 * «كمية غير محدودة» — منتجٌ لا يتتبّع مورّده مخزونه (زد يصدّره `infinite`،
 * وووكومرس `manage_stock: false`). يُخزَّن في `products.stock` رقماً كبيراً لا صفراً،
 * لأن الصفر يعطّل «أضف للسلة».
 *
 * يجب أن يطابق `UNLIMITED_STOCK` في src/utils/stock.ts: الدوال لا تستورد من src/،
 * والواجهة تعرض ما بلغ هذا الحدّ «متوفر» بلا عدد.
 */
exports.UNLIMITED_STOCK = 999;
/**
 * ما بلغ الحدّ لا يُخصم منه عند البيع: كان ٩٩٩ يصير ٩٩٨ فيظهر عدده للعميل
 * ويُنسخ للمورد، وبعد ٩٩٩ بيعة يبلغ الصفر فيتوقف البيع. الإرجاع والإلغاء
 * يزيدانه (١٠٠٠ فأكثر) ويبقى غير محدود.
 */
const isUnlimitedStock = (stock) => Number(stock) >= exports.UNLIMITED_STOCK;
exports.isUnlimitedStock = isUnlimitedStock;
/**
 * معرّف مستندٍ يقبله Firestore: `items[]` في طلبٍ أنشأه العميل لا تتحقق منه القواعد،
 * ومعرّفٌ مثل `__x__` أو `..` يُرفض من الخادم (INVALID_ARGUMENT) فتفشل القراءة كلها
 * ولا يُخصم شيءٌ من بقية الطلب.
 */
const validDocId = (id) => id.length > 0 &&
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
async function decrementOrderStock(db, items, orderId) {
    var _a;
    const wanted = new Map();
    for (const item of Array.isArray(items) ? items : []) {
        const line = (item || {});
        const productId = typeof line.productId === "string" ? line.productId : String((_a = line.productId) !== null && _a !== void 0 ? _a : "");
        const quantity = Number(line.quantity);
        if (!validDocId(productId) || !Number.isFinite(quantity) || quantity <= 0)
            continue;
        wanted.set(productId, (wanted.get(productId) || 0) + quantity);
    }
    const empty = () => ({ decremented: [], unlimited: [], missing: [], already: false });
    if (wanted.size === 0 || !validDocId(String(orderId || "")))
        return empty();
    const ids = [...wanted.keys()];
    const refs = ids.map((id) => db.collection("products").doc(id));
    const marker = db.collection("stockDecrements").doc(String(orderId));
    for (let attempt = 0;; attempt++) {
        const plan = empty();
        const snaps = await db.getAll(...refs);
        snaps.forEach((snap, i) => {
            const id = ids[i];
            if (!snap.exists)
                plan.missing.push(id);
            else if ((0, exports.isUnlimitedStock)(snap.get("stock")))
                plan.unlimited.push(id);
            else
                plan.decremented.push(id);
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
        }
        catch (error) {
            // NOT_FOUND: منتجٌ حُذف بعد القراءة — تُعاد القراءة مرةً بلا هذا المنتج
            const code = error === null || error === void 0 ? void 0 : error.code;
            if (attempt === 0 && (code === 5 || code === "not-found"))
                continue;
            throw error;
        }
    }
}
//# sourceMappingURL=stock.js.map