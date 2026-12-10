import React, { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  Wallet,
  Clock,
  CheckCircle2,
  Undo2,
  FileSpreadsheet,
  Landmark,
  AlertTriangle,
  Receipt,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import {
  subscribeToSupplierOrders,
  subscribeToSupplierPayouts,
} from "../../services/suppliers";
import type { Supplier, SupplierOrder, SupplierPayout } from "../../types";
import {
  orderNetDue,
  shortOrderNo,
  summarizeDues,
} from "../../utils/supplierStats";
import { downloadCsv, fileDateStamp } from "../../utils/exportCsv";
import { formatSAR } from "./supplierStatus";

const PAYOUT_METHOD: Record<string, string> = {
  bank: "تحويل بنكي",
  cash: "نقداً",
  other: "أخرى",
};

const formatDate = (date?: Date) =>
  date ? new Date(date).toLocaleDateString("ar-SA") : "—";

/**
 * كشف حساب المورد: ما استحق، ما قيد التنفيذ، وما صُرف فعلاً.
 * الرقم المهم للمورد هو «جاهز للصرف» — طلبات سُلّمت ولم تُدفع بعد.
 */
const SupplierPayouts: React.FC = () => {
  const { supplier } = useOutletContext<{ supplier: Supplier }>();
  const { user } = useStore();
  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [payouts, setPayouts] = useState<SupplierPayout[]>([]);

  useEffect(() => {
    if (!user) return;
    const unsubOrders = subscribeToSupplierOrders(user.id, setOrders);
    const unsubPayouts = subscribeToSupplierPayouts(user.id, setPayouts);
    return () => {
      unsubOrders();
      unsubPayouts();
    };
  }, [user]);

  const dues = useMemo(() => summarizeDues(orders), [orders]);
  const carried = supplier.carriedCredit || 0;

  const exportStatement = () => {
    const rows: unknown[][] = [
      ["رقم الطلب", "التاريخ", "عدد الأصناف", "المستحق", "مرتجعات", "الصافي"],
      ...dues.payableOrders.map((order) => [
        shortOrderNo(order.orderId),
        formatDate(order.deliveredAt || order.createdAt),
        order.items.length,
        order.supplierTotal || 0,
        order.returnedAmount || 0,
        orderNetDue(order),
      ]),
      [],
      ["الإجمالي الجاهز للصرف", "", "", "", "", dues.unpaidDue],
    ];

    downloadCsv(`مستحقاتي-${fileDateStamp()}`, rows);
  };

  return (
    <>
      <div className="sp-page-head">
        <div>
          <h1>المستحقات وكشف الحساب</h1>
          <p>
            مستحقك يُحسب بعد تسليم الطلب: سعرك × الكمية، ناقص أي مرتجع.
          </p>
        </div>
        {dues.payableOrders.length > 0 && (
          <button className="sp-btn sp-btn-dark" onClick={exportStatement}>
            <FileSpreadsheet size={18} /> تصدير الكشف
          </button>
        )}
      </div>

      {!supplier.iban && (
        <div className="sp-alert sp-alert-warn">
          <AlertTriangle size={16} /> ما سجّلت رقم آيبانك بعد — أضفه من{" "}
          <Link to="/supplier/profile" style={{ textDecoration: "underline" }}>
            بيانات الحساب
          </Link>{" "}
          حتى نحوّل مستحقاتك.
        </div>
      )}

      {carried > 0 && (
        <div className="sp-alert sp-alert-warn">
          <Undo2 size={16} /> رصيد مرتجعات محمول {formatSAR(carried)} — سيُخصم
          من تسويتك القادمة لأن المرتجع سُجّل بعد صرف طلبه.
        </div>
      )}

      <div className="sp-stats">
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon green">
            <Wallet size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(dues.unpaidDue)}</div>
            <div className="sp-stat-label">
              جاهز للصرف ({dues.payableOrders.length} طلب مسلّم)
            </div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon purple">
            <Clock size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(dues.pipelineDue)}</div>
            <div className="sp-stat-label">قيد التنفيذ — يستحق بعد التسليم</div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon blue">
            <CheckCircle2 size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(dues.paidTotal)}</div>
            <div className="sp-stat-label">
              صُرف لك سابقاً ({payouts.length} تسوية)
            </div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon orange">
            <Undo2 size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(dues.returnsTotal)}</div>
            <div className="sp-stat-label">مرتجعات مخصومة</div>
          </div>
        </div>
      </div>

      <div className="sp-card">
        <div className="sp-page-head" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>طلبات تنتظر الصرف</h2>
        </div>

        {dues.payableOrders.length === 0 ? (
          <div className="sp-empty">
            <Wallet size={44} />
            <p>
              ما عندك مستحق جاهز حالياً. مستحق كل طلب يظهر هنا بعد تسليمه.
            </p>
          </div>
        ) : (
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>الطلب</th>
                  <th>تاريخ التسليم</th>
                  <th>الأصناف</th>
                  <th>المستحق</th>
                  <th>مرتجعات</th>
                  <th>الصافي</th>
                </tr>
              </thead>
              <tbody>
                {dues.payableOrders.map((order) => (
                  <tr key={order.id}>
                    <td dir="ltr" style={{ fontWeight: 700 }}>
                      {shortOrderNo(order.orderId)}
                    </td>
                    <td>{formatDate(order.deliveredAt || order.updatedAt)}</td>
                    <td>{order.items.length} صنف</td>
                    <td>{formatSAR(order.supplierTotal || 0)}</td>
                    <td>
                      {order.returnedAmount ? (
                        <span style={{ color: "#b91c1c" }}>
                          − {formatSAR(order.returnedAmount)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td style={{ fontWeight: 800 }}>
                      {formatSAR(orderNetDue(order))}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5} style={{ fontWeight: 700 }}>
                    الإجمالي الجاهز للصرف
                  </td>
                  <td style={{ fontWeight: 800, fontSize: 16 }}>
                    {formatSAR(dues.unpaidDue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <div className="sp-card" style={{ marginTop: 16 }}>
        <div className="sp-page-head" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>سجل التحويلات</h2>
        </div>

        {payouts.length === 0 ? (
          <div className="sp-empty">
            <Receipt size={44} />
            <p>ما صُرفت لك تسوية بعد. كل تحويل يظهر هنا بتفاصيله.</p>
          </div>
        ) : (
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الطلبات</th>
                  <th>الإجمالي</th>
                  <th>خصومات</th>
                  <th>المحوّل</th>
                  <th>الطريقة</th>
                  <th>المرجع</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((payout) => (
                  <tr key={payout.id}>
                    <td>{formatDate(payout.createdAt)}</td>
                    <td>{payout.ordersCount} طلب</td>
                    <td>{formatSAR(payout.grossAmount)}</td>
                    <td>
                      {payout.returnsAmount || payout.adjustment ? (
                        <span style={{ color: "#b91c1c" }}>
                          {formatSAR(
                            (payout.returnsAmount || 0) -
                              Math.min(0, payout.adjustment || 0),
                          )}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td style={{ fontWeight: 800 }}>
                      {formatSAR(payout.netAmount)}
                    </td>
                    <td>
                      <span className="sp-badge sp-badge-ok">
                        <Landmark size={13} />{" "}
                        {PAYOUT_METHOD[payout.method] || payout.method}
                      </span>
                    </td>
                    <td dir="ltr">{payout.reference || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
};

export default SupplierPayouts;
