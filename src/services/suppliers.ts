/**
 * خدمات بوابة الموردين.
 *
 * ثلاث مجموعات في Firestore:
 * - `suppliers/{uid}`   ملف المورد (معرّفه نفس معرّف مستخدمه في Auth).
 * - `supplierProducts`  منتجات يضيفها المورد، تُراجَع ثم تُستورد للمتجر.
 * - `supplierOrders`    نسخة الطلب الخاصة بالمورد، ينشئها الخادم عند توجيه الطلب.
 *
 * ما يغيّر الصلاحيات أو يُنشئ الطلبات يتم في Cloud Functions، لا هنا:
 * العميل لا يملك صلاحية ترقية نفسه مورداً ولا الكتابة في طلبات غيره.
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  writeBatch,
  Timestamp,
  serverTimestamp,
} from "firebase/firestore";
import type { DocumentData, QueryDocumentSnapshot } from "firebase/firestore";
import { httpsCallable, getFunctions } from "firebase/functions";
import { db } from "../config/firebase";
import app from "../config/firebase";
import type {
  Supplier,
  SupplierOrder,
  SupplierOrderStatus,
  SupplierPayout,
  SupplierProduct,
  SupplierProductStatus,
  SupplierShippingMode,
  SupplierStatus,
} from "../types";

const functions = getFunctions(app);

export const suppliersCollection = collection(db, "suppliers");
export const supplierProductsCollection = collection(db, "supplierProducts");
export const supplierOrdersCollection = collection(db, "supplierOrders");
export const supplierPayoutsCollection = collection(db, "supplierPayouts");

/** تحويل التواريخ من Timestamp إلى Date مع الحفاظ على بقية الحقول */
const withDates = <T>(snap: QueryDocumentSnapshot<DocumentData> | DocumentData): T => {
  const data = snap.data() as DocumentData;
  const out: DocumentData = { id: snap.id, ...data };

  for (const key of Object.keys(out)) {
    const value = out[key];
    if (value instanceof Timestamp) out[key] = value.toDate();
  }

  return out as T;
};

// ==================== ملف المورد ====================

export const getSupplier = async (
  supplierId: string,
): Promise<Supplier | null> => {
  const snap = await getDoc(doc(db, "suppliers", supplierId));
  return snap.exists() ? withDates<Supplier>(snap) : null;
};

export const subscribeToSupplier = (
  supplierId: string,
  callback: (supplier: Supplier | null) => void,
) =>
  onSnapshot(doc(db, "suppliers", supplierId), (snap) =>
    callback(snap.exists() ? withDates<Supplier>(snap) : null),
  );

/** كل الموردين — للوحة التحكم فقط (القواعد تمنع غير الإدارة) */
export const subscribeToSuppliers = (
  callback: (suppliers: Supplier[]) => void,
) =>
  onSnapshot(query(suppliersCollection, orderBy("createdAt", "desc")), (snap) =>
    callback(snap.docs.map((d) => withDates<Supplier>(d))),
  );

/** الحقول التي يملك المورد تعديلها في ملفه */
export type SupplierProfileInput = Pick<
  Supplier,
  "companyName" | "ownerName" | "phone"
> &
  Partial<Pick<Supplier, "city" | "commercialRegistration" | "iban">>;

export const updateSupplierProfile = async (
  supplierId: string,
  profile: SupplierProfileInput,
): Promise<void> => {
  await updateDoc(doc(db, "suppliers", supplierId), {
    ...profile,
    updatedAt: serverTimestamp(),
  });
};

// ==================== طلب الانضمام والموافقة (عبر الخادم) ====================

/**
 * يُنشئ ملف مورد بحالة `pending` للمستخدم الحالي. الدور لا يتغيّر هنا —
 * الترقية إلى `supplier` تتم عند موافقة الإدارة داخل الدالة الخادمية.
 */
export const applyAsSupplier = async (data: {
  companyName: string;
  ownerName: string;
  phone: string;
  city?: string;
  commercialRegistration?: string;
}): Promise<{ status: SupplierStatus }> => {
  const fn = httpsCallable(functions, "supplierApply");
  const result = await fn(data);
  return result.data as { status: SupplierStatus };
};

/** موافقة/إيقاف/رفض مورد — إدارة فقط (تُغيّر دور المستخدم أيضاً) */
export const setSupplierStatus = async (data: {
  supplierId: string;
  status: SupplierStatus;
  rejectionReason?: string;
}): Promise<void> => {
  const fn = httpsCallable(functions, "supplierSetStatus");
  await fn(data);
};

/** تغيير طريقة الشحن للمورد — إدارة فقط */
export const setSupplierShippingMode = async (
  supplierId: string,
  shippingMode: SupplierShippingMode,
): Promise<void> => {
  await updateDoc(doc(db, "suppliers", supplierId), {
    shippingMode,
    updatedAt: serverTimestamp(),
  });
};

// ==================== منتجات المورد ====================

export type SupplierProductInput = Omit<
  SupplierProduct,
  "id" | "supplierId" | "status" | "createdAt" | "updatedAt" | "storeProductId"
> & { status?: SupplierProductStatus };

export const addSupplierProduct = async (
  supplierId: string,
  supplierName: string,
  product: SupplierProductInput,
): Promise<string> => {
  const ref = await addDoc(supplierProductsCollection, {
    ...product,
    supplierId,
    supplierName,
    status: product.status ?? "draft",
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  });
  return ref.id;
};

/**
 * إضافة دفعة منتجات (استيراد Excel). Firestore يسمح بـ ٥٠٠ عملية في الدفعة
 * الواحدة، فنقسّم على دفعات ٤٠٠ ونكتبها تباعاً مع تقرير تقدّم.
 */
export const addSupplierProductsBulk = async (
  supplierId: string,
  supplierName: string,
  products: SupplierProductInput[],
  options: {
    status?: SupplierProductStatus;
    onProgress?: (saved: number, total: number) => void;
  } = {},
): Promise<number> => {
  const status = options.status ?? "draft";
  const chunkSize = 400;
  let saved = 0;

  for (let start = 0; start < products.length; start += chunkSize) {
    const chunk = products.slice(start, start + chunkSize);
    const batch = writeBatch(db);

    for (const product of chunk) {
      batch.set(doc(supplierProductsCollection), {
        ...product,
        supplierId,
        supplierName,
        status,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
    }

    await batch.commit();
    saved += chunk.length;
    options.onProgress?.(saved, products.length);
  }

  return saved;
};

export const updateSupplierProduct = async (
  productId: string,
  updates: Partial<SupplierProductInput>,
): Promise<void> => {
  await updateDoc(doc(db, "supplierProducts", productId), {
    ...updates,
    updatedAt: Timestamp.now(),
  });
};

export const deleteSupplierProduct = async (
  productId: string,
): Promise<void> => {
  await deleteDoc(doc(db, "supplierProducts", productId));
};

/** إرسال المنتج للمراجعة. الرفض السابق يُمسح حتى لا يظهر للإدارة سبب قديم. */
export const submitSupplierProduct = async (
  productId: string,
): Promise<void> => {
  await updateDoc(doc(db, "supplierProducts", productId), {
    status: "submitted",
    rejectionReason: "",
    updatedAt: Timestamp.now(),
  });
};

export const subscribeToSupplierProducts = (
  supplierId: string,
  callback: (products: SupplierProduct[]) => void,
) =>
  onSnapshot(
    query(
      supplierProductsCollection,
      where("supplierId", "==", supplierId),
      orderBy("createdAt", "desc"),
    ),
    (snap) => callback(snap.docs.map((d) => withDates<SupplierProduct>(d))),
  );

/** كل منتجات الموردين — لصفحة المراجعة في لوحة التحكم */
export const subscribeToAllSupplierProducts = (
  callback: (products: SupplierProduct[]) => void,
  options: { status?: SupplierProductStatus } = {},
) => {
  const constraints = options.status
    ? [where("status", "==", options.status), orderBy("createdAt", "desc")]
    : [orderBy("createdAt", "desc")];

  return onSnapshot(query(supplierProductsCollection, ...constraints), (snap) =>
    callback(snap.docs.map((d) => withDates<SupplierProduct>(d))),
  );
};

export const getSupplierProduct = async (
  productId: string,
): Promise<SupplierProduct | null> => {
  const snap = await getDoc(doc(db, "supplierProducts", productId));
  return snap.exists() ? withDates<SupplierProduct>(snap) : null;
};

// ==================== استيراد منتج المورد للمتجر ====================

/**
 * ينسخ منتج المورد إلى `products` بسعر البيع الذي حدّدته الإدارة، ويربط
 * الاثنين. يتم في الخادم لأن ربط المنتج بمورده وتغيير حالة المراجعة
 * يجب ألا يعتمدا على العميل.
 */
export const importSupplierProduct = async (data: {
  supplierProductId: string;
  /** سعر البيع النهائي في المتجر */
  storePrice: number;
  featured?: boolean;
  category?: string;
  subcategory?: string;
}): Promise<{ productId: string }> => {
  const fn = httpsCallable(functions, "supplierImportProduct");
  const result = await fn(data);
  return result.data as { productId: string };
};

/**
 * رفض منتج مع سببه. يمر بالخادم لا بالمتصفح ليصل المورد إشعار فوري
 * بالسبب بدل أن يكتشف الرفض بنفسه لاحقاً.
 */
export const rejectSupplierProduct = async (
  productId: string,
  rejectionReason: string,
): Promise<void> => {
  const fn = httpsCallable(functions, "supplierRejectProduct");
  await fn({ supplierProductId: productId, reason: rejectionReason });
};

// ==================== طلبات المورد ====================

export const subscribeToSupplierOrders = (
  supplierId: string,
  callback: (orders: SupplierOrder[]) => void,
) =>
  onSnapshot(
    query(
      supplierOrdersCollection,
      where("supplierId", "==", supplierId),
      orderBy("createdAt", "desc"),
    ),
    (snap) => callback(snap.docs.map((d) => withDates<SupplierOrder>(d))),
  );

/** كل طلبات الموردين — للوحة التحكم */
export const subscribeToAllSupplierOrders = (
  callback: (orders: SupplierOrder[]) => void,
) =>
  onSnapshot(
    query(supplierOrdersCollection, orderBy("createdAt", "desc")),
    (snap) => callback(snap.docs.map((d) => withDates<SupplierOrder>(d))),
  );

/**
 * تحديث حالة طلب المورد. القواعد تسمح للمورد بتغيير الحالة والتتبع فقط،
 * ومشغّل في الخادم يزامن الحالة مع الطلب الأصلي في المتجر.
 */
export const updateSupplierOrderStatus = async (
  supplierOrderId: string,
  status: SupplierOrderStatus,
  extra: {
    trackingNumber?: string;
    trackingCompany?: string;
    supplierNote?: string;
    cancelReason?: string;
  } = {},
): Promise<void> => {
  const updates: Record<string, unknown> = {
    status,
    ...extra,
    updatedAt: Timestamp.now(),
  };

  if (status === "accepted") updates.acceptedAt = Timestamp.now();
  if (status === "shipped") updates.shippedAt = Timestamp.now();
  if (status === "delivered") updates.deliveredAt = Timestamp.now();

  await updateDoc(doc(db, "supplierOrders", supplierOrderId), updates);
};

export const getSupplierOrder = async (
  supplierOrderId: string,
): Promise<SupplierOrder | null> => {
  const snap = await getDoc(doc(db, "supplierOrders", supplierOrderId));
  return snap.exists() ? withDates<SupplierOrder>(snap) : null;
};

/** طلبات مورد واحد دفعة واحدة (تقارير لوحة التحكم) */
export const getSupplierOrders = async (
  supplierId: string,
): Promise<SupplierOrder[]> => {
  const snap = await getDocs(
    query(
      supplierOrdersCollection,
      where("supplierId", "==", supplierId),
      orderBy("createdAt", "desc"),
    ),
  );
  return snap.docs.map((d) => withDates<SupplierOrder>(d));
};

/** يستخدمه المشغّل الخادمي فقط في الاختبارات المحلية */
export const upsertSupplierDoc = async (
  supplierId: string,
  data: Partial<Supplier>,
): Promise<void> => {
  await setDoc(
    doc(db, "suppliers", supplierId),
    { ...data, updatedAt: serverTimestamp() },
    { merge: true },
  );
};

/**
 * طلب إلغاء من المورد. لا يلغي الطلب بنفسه — القواعد تمنعه — بل يرفع
 * طلباً تقرّره الإدارة، فلا يُلغى طلب مدفوع بضغطة زر من المورد.
 */
export const requestSupplierOrderCancel = async (
  supplierOrderId: string,
  reason: string,
): Promise<void> => {
  await updateDoc(doc(db, "supplierOrders", supplierOrderId), {
    cancelRequest: { reason, at: Timestamp.now() },
    updatedAt: Timestamp.now(),
  });
};

/** قرار الإدارة في طلب الإلغاء — موافقة تلغي الطلب وتعيد المخزون */
export const decideSupplierOrderCancel = async (data: {
  supplierOrderId: string;
  approve: boolean;
  note?: string;
}): Promise<{ cancelled: boolean }> => {
  const fn = httpsCallable(functions, "supplierDecideCancel");
  const result = await fn(data);
  return result.data as { cancelled: boolean };
};

/** توجيه طلب للموردين يدوياً (طلب قديم أو لم يُوجّه لأي سبب) — إدارة فقط */
export const routeOrderToSuppliers = async (
  orderId: string,
): Promise<{ supplierOrderIds: string[] }> => {
  const fn = httpsCallable(functions, "supplierRouteOrder");
  const result = await fn({ orderId });
  return result.data as { supplierOrderIds: string[] };
};

// ==================== المرتجعات والتسويات ====================

/** تسجيل مرتجع على صنف: يُخصم من مستحق المورد وتُعاد الكمية للمخزون */
export const registerSupplierReturn = async (data: {
  supplierOrderId: string;
  productId: string;
  quantity: number;
  reason?: string;
}): Promise<{ amount: number }> => {
  const fn = httpsCallable(functions, "supplierRegisterReturn");
  const result = await fn(data);
  return result.data as { amount: number };
};

export interface CreatePayoutInput {
  supplierId: string;
  /** معرّفات طلبات المورد المشمولة — مسلّمة وغير مدفوعة */
  orderIds: string[];
  method: "bank" | "cash" | "other";
  reference?: string;
  note?: string;
  /** خصم أو إضافة يدوية (سالب = خصم) */
  adjustment?: number;
  adjustmentNote?: string;
}

export interface CreatePayoutResult {
  payoutId: string;
  netAmount: number;
  grossAmount: number;
  returnsAmount: number;
  usedCredit: number;
}

/**
 * صرف تسوية: مستند واحد يغطّي الطلبات المختارة ويعلّمها مدفوعة.
 * كل الحساب في الخادم حتى لا يُصرف طلب مرتين.
 */
export const createSupplierPayout = async (
  input: CreatePayoutInput,
): Promise<CreatePayoutResult> => {
  const fn = httpsCallable(functions, "supplierCreatePayout");
  const result = await fn(input);
  return result.data as CreatePayoutResult;
};

/** تسويات مورد واحد — يراها المورد والإدارة */
export const subscribeToSupplierPayouts = (
  supplierId: string,
  callback: (payouts: SupplierPayout[]) => void,
) =>
  onSnapshot(
    query(
      supplierPayoutsCollection,
      where("supplierId", "==", supplierId),
      orderBy("createdAt", "desc"),
    ),
    (snap) => callback(snap.docs.map((d) => withDates<SupplierPayout>(d))),
  );

/** كل التسويات — للوحة التحكم */
export const subscribeToAllPayouts = (
  callback: (payouts: SupplierPayout[]) => void,
) =>
  onSnapshot(
    query(supplierPayoutsCollection, orderBy("createdAt", "desc")),
    (snap) => callback(snap.docs.map((d) => withDates<SupplierPayout>(d))),
  );

export const getSupplierPayouts = async (
  supplierId: string,
): Promise<SupplierPayout[]> => {
  const snap = await getDocs(
    query(
      supplierPayoutsCollection,
      where("supplierId", "==", supplierId),
      orderBy("createdAt", "desc"),
    ),
  );
  return snap.docs.map((d) => withDates<SupplierPayout>(d));
};
