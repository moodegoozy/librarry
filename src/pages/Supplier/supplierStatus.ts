import type { SupplierOrderStatus, SupplierProductStatus } from "../../types";

/** تسميات وألوان موحّدة بين بوابة المورد ولوحة التحكم */
export const ORDER_STATUS_META: Record<
  SupplierOrderStatus,
  { label: string; className: string }
> = {
  new: { label: "جديد", className: "sp-badge-wait" },
  accepted: { label: "مقبول", className: "sp-badge-info" },
  preparing: { label: "قيد التجهيز", className: "sp-badge-purple" },
  shipped: { label: "تم الشحن", className: "sp-badge-info" },
  delivered: { label: "تم التسليم", className: "sp-badge-ok" },
  cancelled: { label: "ملغي", className: "sp-badge-danger" },
};

export const PRODUCT_STATUS_META: Record<
  SupplierProductStatus,
  { label: string; className: string }
> = {
  draft: { label: "مسودة", className: "sp-badge-muted" },
  submitted: { label: "تحت المراجعة", className: "sp-badge-wait" },
  imported: { label: "معروض في المتجر", className: "sp-badge-ok" },
  rejected: { label: "مرفوض", className: "sp-badge-danger" },
};

/** الخطوة التالية المتاحة للمورد في كل حالة */
export const NEXT_ORDER_STATUS: Partial<
  Record<SupplierOrderStatus, { next: SupplierOrderStatus; label: string }>
> = {
  new: { next: "accepted", label: "قبول الطلب" },
  accepted: { next: "preparing", label: "بدء التجهيز" },
  preparing: { next: "shipped", label: "تم الشحن" },
  shipped: { next: "delivered", label: "تم التسليم" },
};

/**
 * الخطوة التالية مع مراعاة طريقة الشحن: تأكيد التسليم يملكه من يشحن —
 * المورد في الشحن المباشر، والمتجر فيما يجهّزه المورد له فقط.
 * (القواعد في `firestore.rules` تطبّق نفس الشرط على الكتابة.)
 */
export const nextStatusForSupplier = (order: {
  status: SupplierOrderStatus;
  shippingMode?: string;
}): { next: SupplierOrderStatus; label: string } | null => {
  const step = NEXT_ORDER_STATUS[order.status];
  if (!step) return null;
  if (step.next === "delivered" && order.shippingMode !== "direct") return null;
  return step;
};

/** حالة السداد كما تُعرض للمورد وللإدارة */
export const SETTLEMENT_META: Record<
  "paid" | "unpaid",
  { label: string; className: string }
> = {
  paid: { label: "مستحقه مصروف", className: "sp-badge-ok" },
  unpaid: { label: "غير مصروف", className: "sp-badge-wait" },
};

export const formatSAR = (value: number): string =>
  `${new Intl.NumberFormat("ar-SA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0)} ر.س`;
