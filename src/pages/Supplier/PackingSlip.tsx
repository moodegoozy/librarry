import React from "react";
import { X, Printer } from "lucide-react";
import type { SupplierOrder } from "../../types";
import { shortOrderNo } from "../../utils/supplierStats";

/**
 * بوليصة تجهيز للطباعة.
 *
 * بلا أسعار إطلاقاً: في الشحن المباشر تمشي الورقة مع الشحنة إلى العميل،
 * وسعر المورد شأن بينه وبين المتجر — لا يُطبع في ورقة يراها العميل.
 */
const PackingSlip: React.FC<{
  order: SupplierOrder;
  storeName?: string;
  onClose: () => void;
}> = ({ order, storeName = "جبوري للإلكترونيات", onClose }) => {
  const totalPieces = order.items.reduce(
    (sum, item) => sum + (item.quantity || 0),
    0,
  );

  return (
    <div className="sp-modal" onClick={onClose}>
      <div
        className="sp-modal-card sp-print-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sp-modal-head sp-no-print">
          <h2>بوليصة تجهيز</h2>
          <button
            className="sp-menu-btn"
            style={{ display: "block" }}
            onClick={onClose}
            aria-label="إغلاق"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sp-slip">
          <div className="sp-slip-head">
            <div>
              <strong style={{ fontSize: 18 }}>{storeName}</strong>
              <div style={{ color: "#64748b", fontSize: 13 }}>
                بوليصة تجهيز — {order.supplierName || "المورد"}
              </div>
            </div>
            <div style={{ textAlign: "left" }}>
              <div dir="ltr" style={{ fontSize: 20, fontWeight: 800 }}>
                {shortOrderNo(order.orderId)}
              </div>
              <div style={{ color: "#64748b", fontSize: 13 }}>
                {order.createdAt
                  ? new Date(order.createdAt).toLocaleString("ar-SA")
                  : ""}
              </div>
            </div>
          </div>

          <div className="sp-slip-meta">
            <span>
              <strong>طريقة التنفيذ:</strong>{" "}
              {order.shippingMode === "direct"
                ? "شحن مباشر من المورد للعميل"
                : "تجهيز للمتجر — الشحن من المتجر"}
            </span>
            <span>
              <strong>عدد القطع:</strong> {totalPieces}
            </span>
            {order.trackingNumber && (
              <span>
                <strong>التتبع:</strong>{" "}
                <span dir="ltr">{order.trackingNumber}</span>
                {order.trackingCompany ? ` — ${order.trackingCompany}` : ""}
              </span>
            )}
          </div>

          <table className="sp-table sp-slip-table">
            <thead>
              <tr>
                <th style={{ width: 40 }}>#</th>
                <th>الصنف</th>
                <th>الخيارات</th>
                <th style={{ width: 80 }}>الكمية</th>
                <th style={{ width: 70 }}>تم</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, index) => (
                <tr key={`${item.productId}-${index}`}>
                  <td>{index + 1}</td>
                  <td>
                    <strong>{item.name}</strong>
                  </td>
                  <td style={{ color: "#64748b", fontSize: 13 }}>
                    {item.selectedVariants
                      ? Object.entries(item.selectedVariants)
                          .map(([key, value]) => `${key}: ${value}`)
                          .join(" — ")
                      : "—"}
                  </td>
                  <td style={{ fontWeight: 800, fontSize: 16 }}>
                    {item.quantity}
                  </td>
                  <td>
                    <span className="sp-slip-check" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {order.customer && (
            <div className="sp-slip-box">
              <strong>عنوان التسليم</strong>
              <div>
                {order.customer.name} —{" "}
                <span dir="ltr">{order.customer.phone}</span>
              </div>
              <div>
                {[
                  order.customer.city,
                  order.customer.district,
                  order.customer.street,
                  order.customer.building,
                ]
                  .filter(Boolean)
                  .join("، ")}
              </div>
              {order.customer.nationalAddress && (
                <div style={{ color: "#64748b" }}>
                  العنوان الوطني: {order.customer.nationalAddress}
                </div>
              )}
              {order.customer.notes && (
                <div style={{ color: "#64748b" }}>
                  ملاحظات العميل: {order.customer.notes}
                </div>
              )}
            </div>
          )}

          <div className="sp-slip-sign">
            <div>
              اسم المجهّز: ______________________
              <br />
              التوقيع: ______________________
            </div>
            <div>
              تاريخ التجهيز: ______________________
              <br />
              المستلم: ______________________
            </div>
          </div>
        </div>

        <div className="sp-modal-actions sp-no-print">
          <button
            className="sp-btn sp-btn-primary"
            onClick={() => window.print()}
          >
            <Printer size={17} /> طباعة
          </button>
          <button className="sp-btn sp-btn-ghost" onClick={onClose}>
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};

export default PackingSlip;
