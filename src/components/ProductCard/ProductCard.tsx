import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShoppingCart, Heart, Eye, Star, Zap } from "lucide-react";
import type { Product } from "../../types";
import { useStore } from "../../store/useStore";
import BuyNowModal from "../BuyNowModal/BuyNowModal";
import { PLACEHOLDER_IMAGE, handleImageError } from "../../utils/productImage";
import { isOutOfStock } from "../../utils/stock";
import "./ProductCard.css";
import "./ProductCard.premium.css";

interface ProductCardProps {
  product: Product;
}

const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { addToCart, toggleWishlist, isInWishlist, categories } = useStore();
  const navigate = useNavigate();
  const [showBuyNow, setShowBuyNow] = useState(false);
  const wishlisted = isInWishlist(product.id);
  // سالبٌ بعد بيعٍ زائد يُعدّ نافداً أيضاً — الشارة والزرّان يقرؤون الشرط نفسه
  const soldOut = isOutOfStock(product.stock);

  // المنتجات ذات الخيارات تحتاج اختياراً أولاً — نوجّه لصفحة المنتج
  const handleBuyNow = () => {
    if (product.hasVariants) {
      navigate(`/product/${product.id}`);
      return;
    }
    setShowBuyNow(true);
  };

  // وكذلك الإضافة للسلة: من البطاقة كانت تُضيف المنتج بلا خيار وبالسعر الأساسي
  // (أقل الخيارات سعراً)، فيُباع الخيار الأغلى بسعر الأرخص
  const handleAddToCart = () => {
    if (product.hasVariants) {
      navigate(`/product/${product.id}`);
      return;
    }
    addToCart(product);
  };

  const categoryName =
    categories.find((c) => c.id === product.category)?.name || product.category;

  // خصم حقيقي فقط: سعر قديم مساوٍ للسعر أو أقل ليس تخفيضاً
  const hasDiscount = !!product.oldPrice && product.oldPrice > product.price;
  const discount = hasDiscount
    ? Math.round(((product.oldPrice! - product.price) / product.oldPrice!) * 100)
    : 0;

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("ar-SA", {
      style: "currency",
      currency: "SAR",
    }).format(price);
  };

  return (
    <div className="product-card fade-in">
      {/* Badges */}
      <div className="product-badges">
        {discount > 0 && <span className="badge-discount">-{discount}%</span>}
        {product.featured && <span className="badge-featured">مميز</span>}
        {soldOut && <span className="badge-soldout">نفذت الكمية</span>}
      </div>

      {/* Image */}
      <Link to={`/product/${product.id}`} className="product-image">
        <img
          src={product.images[0] || PLACEHOLDER_IMAGE}
          onError={handleImageError}
          alt={product.name}
          loading="lazy"
        />
      </Link>

      {/* Quick Actions */}
      <div className="product-actions">
        <button
          className={`action-icon ${wishlisted ? "wishlisted" : ""}`}
          title="أضف للمفضلة"
          onClick={() => toggleWishlist(product.id)}
        >
          <Heart
            size={18}
            fill={wishlisted ? "#ef4444" : "none"}
            color={wishlisted ? "#ef4444" : "currentColor"}
          />
        </button>
        <Link
          to={`/product/${product.id}`}
          className="action-icon"
          title="عرض سريع"
        >
          <Eye size={18} />
        </Link>
      </div>

      {/* Content */}
      <div className="product-content">
        <span className="product-category">{categoryName}</span>

        <Link to={`/product/${product.id}`}>
          <h3 className="product-title">{product.name}</h3>
        </Link>

        {/* Rating */}
        <div className="product-rating">
          {[...Array(5)].map((_, i) => (
            <Star
              key={i}
              size={14}
              fill={i < 4 ? "#fbbf24" : "none"}
              color="#fbbf24"
            />
          ))}
          <span>(120)</span>
        </div>

        {/* Price */}
        <div className="product-pricing">
          <span className="current-price">{formatPrice(product.price)}</span>
          {hasDiscount && (
            <span className="old-price">{formatPrice(product.oldPrice!)}</span>
          )}
        </div>

        {/* Add to Cart + Buy Now */}
        <div className="product-buttons">
          <button
            className="add-to-cart-btn"
            onClick={handleAddToCart}
            disabled={soldOut}
          >
            <ShoppingCart size={18} />
            <span>أضف للسلة</span>
          </button>
          <button
            className="buy-now-btn"
            onClick={handleBuyNow}
            disabled={soldOut}
          >
            <Zap size={18} />
            <span>اشترِ الآن</span>
          </button>
        </div>
      </div>

      {showBuyNow && (
        <BuyNowModal product={product} onClose={() => setShowBuyNow(false)} />
      )}
    </div>
  );
};

export default ProductCard;
