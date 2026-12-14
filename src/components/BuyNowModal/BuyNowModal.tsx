import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X, Zap } from "lucide-react";
import type { Product } from "../../types";
import { useStore } from "../../store/useStore";
import PhoneAuth from "../PhoneAuth/PhoneAuth";
import { PLACEHOLDER_IMAGE, handleImageError } from "../../utils/productImage";
import { isOutOfStock } from "../../utils/stock";
import "./BuyNowModal.css";

/**
 * نافذة الشراء السريع.
 *
 * العميل المسجّل: يُضاف المنتج للسلة ويُنقل لصفحة الدفع مباشرة.
 * الزائر: يتحقق برقم جواله عبر رمز OTP (نعيد استخدام PhoneAuth نفسه
 * المستخدم في صفحة الدفع)، ثم يُكمل تلقائياً لصفحة الدفع.
 */

interface BuyNowModalProps {
  /**
   * المنتج كما يدخل السلة: صفحة المنتج تمرّر فيه سعر الخيار المختار وسعره
   * القديم، فالنافذة تعرض ذلك السعر وتُضيف به — لا السعر الأساسي.
   */
  product: Product;
  quantity?: number;
  selectedVariants?: Record<string, string>;
  /** صور المتغيّر المختار إن وُجدت */
  images?: string[];
  onClose: () => void;
}

const BuyNowModal: React.FC<BuyNowModalProps> = ({
  product,
  quantity = 1,
  selectedVariants,
  images,
  onClose,
}) => {
  const navigate = useNavigate();
  const { user, addToCart } = useStore();
  const [proceeding, setProceeding] = useState(false);
  // نضمن ألا نُضيف المنتج أكثر من مرة مهما تكرّر التصيير
  const doneRef = useRef(false);
  // الشرط نفسه الذي يعطّل زرّ «اشترِ الآن»: صفرٌ أو سالب = نافد، فلا يُضاف للسلة
  const soldOut = isOutOfStock(product.stock);

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("ar-SA", {
      style: "currency",
      currency: "SAR",
    }).format(price);

  const proceedToCheckout = React.useCallback(() => {
    if (doneRef.current || soldOut) return;
    doneRef.current = true;
    setProceeding(true);

    addToCart(
      {
        ...product,
        ...(images && images.length > 0 ? { images } : {}),
        selectedVariants,
      },
      quantity
    );
    navigate("/checkout");
  }, [addToCart, images, navigate, product, quantity, selectedVariants, soldOut]);

  // العميل مسجّل بالفعل — لا داعي لأي تحقق
  useEffect(() => {
    if (user) proceedToCheckout();
  }, [user, proceedToCheckout]);

  // منع تمرير الصفحة خلف النافذة
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // إغلاق بمفتاح Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="buynow-overlay"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="buynow-modal">
        <div className="buynow-header">
          <span className="buynow-title">
            <Zap size={18} />
            الشراء السريع
          </span>
          <button
            type="button"
            className="buynow-close"
            onClick={onClose}
            aria-label="إغلاق"
          >
            <X size={20} />
          </button>
        </div>

        {/* ملخص المنتج */}
        <div className="buynow-product">
          <img
            src={(images && images[0]) || product.images?.[0] || PLACEHOLDER_IMAGE}
            onError={handleImageError}
            alt={product.name}
          />
          <div className="buynow-product-info">
            <h4>{product.name}</h4>
            {selectedVariants && Object.keys(selectedVariants).length > 0 && (
              <span className="buynow-variants">
                {Object.entries(selectedVariants)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(" | ")}
              </span>
            )}
            <div className="buynow-price-row">
              <span className="buynow-price">
                {formatPrice(product.price * quantity)}
              </span>
              {quantity > 1 && (
                <span className="buynow-qty">الكمية: {quantity}</span>
              )}
            </div>
          </div>
        </div>

        <div className="buynow-body">
          {soldOut ? (
            <p className="buynow-proceeding">نفذت الكمية</p>
          ) : proceeding ? (
            <p className="buynow-proceeding">جاري تحويلك لإتمام الطلب...</p>
          ) : (
            <PhoneAuth mode="checkout" onSuccess={() => proceedToCheckout()} />
          )}
        </div>
      </div>
    </div>
  );
};

export default BuyNowModal;
