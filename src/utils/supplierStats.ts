/**
 * حسابات مستحقات الموردين وأدائهم.
 *
 * ملف نقي بلا React ولا Firestore: نفس الأرقام تُعرض للمورد في كشف حسابه
 * وللإدارة في صفحة المورد، فلا يختلف رقمان على نفس الطلب.
 *
 * قاعدة المال: المستحق = سعر المورد × الكمية، يُصرف بعد التسليم فقط،
 * وتُخصم منه المرتجعات.
 */
import type { SupplierOrder, SupplierPerformance } from "../types";

/** المدة المتوقّعة للشحن من وصول الطلب — ما تجاوزها يُحسب متأخراً */
export const DEFAULT_SHIP_SLA_HOURS = 48;

/** صافي مستحق الطلب: مستحقه ناقص ما ارتجع منه */
export const orderNetDue = (order: SupplierOrder): number =>
  Math.max(0, (order.supplierTotal || 0) - (order.returnedAmount || 0));

/** طلب جاهز للصرف: سُلّم ولم يُدفع في تسوية سابقة */
export const isPayable = (order: SupplierOrder): boolean =>
  order.status === "delivered" && order.settlementStatus !== "paid";

/** طلب ما زال في الطريق — مستحقه متوقّع لا مستحق */
export const isPipeline = (order: SupplierOrder): boolean =>
  !["delivered", "cancelled"].includes(order.status);

export interface SupplierDueSummary {
  /** الطلبات التي تدخل التسوية القادمة */
  payableOrders: SupplierOrder[];
  /** مستحق مسلّم وغير مدفوع — هذا ما تدفعه الآن */
  unpaidDue: number;
  /** مستحق متوقّع من طلبات قيد التنفيذ */
  pipelineDue: number;
  /** ما صُرف فعلاً في تسويات سابقة */
  paidTotal: number;
  /** مجموع المرتجعات على كل الطلبات */
  returnsTotal: number;
  ordersCount: number;
}

export const summarizeDues = (orders: SupplierOrder[]): SupplierDueSummary => {
  const payableOrders = orders.filter(isPayable);

  return {
    payableOrders,
    unpaidDue: round2(
      payableOrders.reduce((sum, order) => sum + orderNetDue(order), 0),
    ),
    pipelineDue: round2(
      orders
        .filter(isPipeline)
        .reduce((sum, order) => sum + orderNetDue(order), 0),
    ),
    paidTotal: round2(
      orders
        .filter((order) => order.settlementStatus === "paid")
        .reduce((sum, order) => sum + orderNetDue(order), 0),
    ),
    returnsTotal: round2(
      orders.reduce((sum, order) => sum + (order.returnedAmount || 0), 0),
    ),
    ordersCount: orders.length,
  };
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** فرق الساعات بين تاريخين — `null` إن نقص أحدهما */
const hoursBetween = (
  from?: Date | null,
  to?: Date | null,
): number | null => {
  if (!from || !to) return null;
  const diff = new Date(to).getTime() - new Date(from).getTime();
  if (!isFinite(diff) || diff < 0) return null;
  return diff / 36e5;
};

const average = (values: number[]): number | null =>
  values.length === 0
    ? null
    : round2(values.reduce((sum, value) => sum + value, 0) / values.length);

/**
 * أداء المورد من طلباته: نسبة التنفيذ، سرعة القبول والشحن، والتأخير.
 * هذه هي الأرقام التي تقرر مع من تستمر ومن توقفه.
 */
export const computePerformance = (
  orders: SupplierOrder[],
  options: { shipWithinHours?: number } = {},
): SupplierPerformance => {
  const sla = options.shipWithinHours ?? DEFAULT_SHIP_SLA_HOURS;
  const delivered = orders.filter((o) => o.status === "delivered").length;
  const cancelled = orders.filter((o) => o.status === "cancelled").length;
  const closed = delivered + cancelled;

  const acceptHours = orders
    .map((o) => hoursBetween(o.createdAt, o.acceptedAt))
    .filter((value): value is number => value !== null);

  const shipHours = orders
    .map((o) => hoursBetween(o.acceptedAt || o.createdAt, o.shippedAt))
    .filter((value): value is number => value !== null);

  const now = new Date();
  const lateCount = orders.filter((order) => {
    if (order.status === "cancelled") return false;

    // شُحن متأخراً، أو ما زال معلّقاً وتجاوز المدة
    const shipped = hoursBetween(order.createdAt, order.shippedAt);
    if (shipped !== null) return shipped > sla;
    if (order.status === "delivered") return false;

    const waiting = hoursBetween(order.createdAt, now);
    return waiting !== null && waiting > sla;
  }).length;

  const dues = summarizeDues(orders);

  return {
    ordersCount: orders.length,
    delivered,
    cancelled,
    fulfillmentRate: closed === 0 ? 0 : Math.round((delivered / closed) * 100),
    cancelRate: closed === 0 ? 0 : Math.round((cancelled / closed) * 100),
    avgAcceptHours: average(acceptHours),
    avgShipHours: average(shipHours),
    lateCount,
    unpaidDue: dues.unpaidDue,
    paidTotal: dues.paidTotal,
  };
};

/** رقم طلب مقروء للعميل والمورد: آخر ٨ خانات بحروف كبيرة */
export const shortOrderNo = (orderId: string): string =>
  `#${(orderId || "").slice(-8).toUpperCase()}`;

/** صياغة ساعات بالعربي: «٣ ساعات» أو «يومان» */
export const formatHours = (hours: number | null): string => {
  if (hours === null) return "—";
  if (hours < 1) return `${Math.round(hours * 60)} دقيقة`;
  if (hours < 24) return `${Math.round(hours)} ساعة`;
  const days = Math.round((hours / 24) * 10) / 10;
  return `${days} يوم`;
};
