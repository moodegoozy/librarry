import React, { useState, useEffect, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ShoppingCart,
  Heart,
  Share2,
  Truck,
  Shield,
  RotateCcw,
  Minus,
  Plus,
  ChevronRight,
  Star,
  Package,
  ArrowRight,
  Palette,
  Ruler,
  Loader,
  Zap,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import { getProductById, getProductsPage } from "../../services/firestore";
import { resolveCategory } from "../../utils/shipping";
import type { Product } from "../../types";
import ProductCard from "../../components/ProductCard/ProductCard";
import BuyNowModal from "../../components/BuyNowModal/BuyNowModal";
import { PLACEHOLDER_IMAGE, handleImageError } from "../../utils/productImage";
import { isOutOfStock, isUnlimitedStock } from "../../utils/stock";
import "./ProductDetail.css";

// تحويل HTML إلى نص عادي
const stripHtml = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const body = doc.body;
  body.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  body.querySelectorAll("p, div, li").forEach((el) => {
    el.prepend(document.createTextNode("\n"));
    el.append(document.createTextNode("\n"));
  });
  return (body.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
};

const cleanDescription = (desc: string): string => {
  if (desc.includes("<")) return stripHtml(desc);
  return desc;
};

const ProductDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { products, addToCart, toggleWishlist, isInWishlist, categories } =
    useStore();
  const [selectedImage, setSelectedImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState<
    "description" | "specs" | "shipping"
  >("description");
  const [addedToCart, setAddedToCart] = useState(false);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [showBuyNow, setShowBuyNow] = useState(false);

  // نقرأ مستنداً واحداً بدل الكتالوج كله. وإن كان المنتج محمّلاً مسبقاً
  // (قادمين من صفحة قائمة) نعرضه فوراً بلا انتظار ثم نُحدّثه من الخادم.
  const cached = useMemo(
    () => products.find((p) => p.id === id) ?? null,
    [products, id],
  );
  const [fetched, setFetched] = useState<Product | null>(null);
  const [fetchDone, setFetchDone] = useState(false);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);

  // إعادة الضبط عند تغيّر المنتج أثناء العرض — النمط الذي توصي به React
  // بدل مزامنتها في تأثير (الذي يسبب دورة عرض إضافية)
  const [trackedId, setTrackedId] = useState(id);
  if (trackedId !== id) {
    setTrackedId(id);
    setFetched(null);
    setFetchDone(false);
    setRelatedProducts([]);
  }

  const product = fetched ?? (fetchDone ? null : cached);
  const loadingProduct = !fetchDone && !cached;

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    getProductById(id)
      .then((fresh) => {
        if (!cancelled) setFetched(fresh);
      })
      .catch((error) => {
        console.error("Error loading product:", error);
      })
      .finally(() => {
        if (!cancelled) setFetchDone(true);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const categoryName = product
    ? resolveCategory(product.category, categories)?.name || product.category
    : "";

  // منتجات ذات صلة — استعلام مُصغّر بدل مسح الكتالوج
  useEffect(() => {
    if (!product?.category) return;
    let cancelled = false;

    const category = resolveCategory(product.category, categories);
    const aliases = [
      ...new Set(
        [product.category, category?.id, category?.name, category?.nameEn]
          .filter((v): v is string => Boolean(v)),
      ),
    ];

    getProductsPage({ pageSize: 8, categoryAliases: aliases })
      .then(({ products: page }) => {
        if (cancelled) return;
        setRelatedProducts(page.filter((p) => p.id !== product.id).slice(0, 4));
      })
      .catch((error) => {
        console.error("Error loading related products:", error);
      });

    return () => {
      cancelled = true;
    };
  }, [product?.id, product?.category, categories]);

  // إعادة تعيين عند تغيير المنتج
  useEffect(() => {
    setSelectedImage(0);
    setQuantity(1);
    setAddedToCart(false);
    setSelectedVariants({});
    window.scrollTo(0, 0);
  }, [id]);

  // الحصول على صور المتغير المختار (اللون)
  const variantImages = useMemo((): string[] | null => {
    if (!product?.hasVariants || !product.variantTypes) return null;
    
    const colorType = product.variantTypes.find(
      (vt) => vt.name === "اللون" || (vt.name || "").toLowerCase() === "color"
    );
    
    if (colorType && selectedVariants[colorType.name]) {
      const selectedOption = colorType.options.find(
        (opt) => opt.value === selectedVariants[colorType.name]
      );
      // جرب images أولاً، ثم image كـ fallback
      if (selectedOption?.images && selectedOption.images.length > 0) {
        return selectedOption.images;
      }
      if (selectedOption?.image) {
        return [selectedOption.image];
      }
    }
    return null;
  }, [product, selectedVariants]);

  // الصور المعروضة (صور المتغير أو الصور الأصلية)
  const displayImages: string[] = variantImages || product?.images || [];

  // التحقق من اكتمال اختيار المتغيرات
  const allVariantsSelected = useMemo(() => {
    if (!product?.hasVariants || !product.variantTypes) return true;
    return product.variantTypes.every((vt) => selectedVariants[vt.name]);
  }, [product, selectedVariants]);

  // اختيار متغير
  const handleSelectVariant = (typeName: string, value: string) => {
    setSelectedVariants((prev) => ({ ...prev, [typeName]: value }));
    
    // إذا اختار لون، غير الصورة الرئيسية
    if (typeName === "اللون" || typeName.toLowerCase() === "color") {
      setSelectedImage(0);
    }
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("ar-SA", {
      style: "currency",
      currency: "SAR",
    }).format(price);
  };

  // المنتج كما يدخل السلة، من «أضف للسلة» ومن «اشترِ الآن» معاً.
  // نمرّر سعر الخيار المختار لا السعر الأساسي — وإلا بِيع الخيار
  // الأغلى بسعر الأرخص. وكانت «اشترِ الآن» تمرّر المنتج الخام فوقعت في ذلك.
  const buildCartProduct = (current: Product) => ({
    ...current,
    price: displayPrice,
    ...(displayOldPrice !== undefined && { oldPrice: displayOldPrice }),
    selectedVariants: Object.keys(selectedVariants).length > 0 ? selectedVariants : undefined,
    images: displayImages, // استخدم صور المتغير المختار
  });

  const handleAddToCart = () => {
    if (product) {
      // إذا المنتج له متغيرات ولم يتم اختيارها كلها
      if (product.hasVariants && product.variantTypes && !allVariantsSelected) {
        alert("يرجى اختيار جميع الخيارات قبل الإضافة للسلة");
        return;
      }

      // إضافة المنتج مع معلومات المتغيرات
      addToCart(buildCartProduct(product), quantity);
      setAddedToCart(true);
      setTimeout(() => setAddedToCart(false), 2000);
    }
  };

  // الشراء السريع — نفس شروط الإضافة للسلة، لكن يفتح نافذة التحقق مباشرة
  const handleBuyNow = () => {
    if (!product) return;
    if (product.hasVariants && product.variantTypes && !allVariantsSelected) {
      alert("يرجى اختيار جميع الخيارات أولاً");
      return;
    }
    setShowBuyNow(true);
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: product?.name,
        url: window.location.href,
      });
    } else {
      navigator.clipboard.writeText(window.location.href);
      alert("تم نسخ الرابط!");
    }
  };

  if (!product && loadingProduct) {
    return (
      <div className="product-detail-page">
        <div className="container">
          <div className="not-found" style={{ padding: '80px 20px', textAlign: 'center' }}>
            <Loader size={40} className="spinning" />
            <p>جاري تحميل المنتج...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="product-detail-page">
        <div className="container">
          <div className="not-found">
            <Package size={80} />
            <h2>المنتج غير موجود</h2>
            <p>عذراً، لم نتمكن من العثور على هذا المنتج</p>
            <Link to="/products" className="btn btn-primary btn-lg">
              تصفح المنتجات
            </Link>
          </div>
        </div>
      </div>
    );
  }

  /**
   * الخيار المطابق لاختيار العميل.
   *
   * لكل خيار سعره ومخزونه، فعرض سعر المنتج الأساسي بينما يختار العميل
   * خياراً أغلى يعني بيعه بأقل من تكلفته.
   */
  const activeVariant =
    product.hasVariants && Array.isArray(product.variants)
      ? product.variants.find((v) =>
          Object.entries(v.options || {}).every(
            ([key, value]) => selectedVariants[key] === value
          )
        )
      : undefined;

  const displayPrice = activeVariant?.price ?? product.price;
  const displayOldPrice = activeVariant?.oldPrice ?? product.oldPrice;

  // صفرٌ أو سالب (بيعٌ زائد) = نافد، في الشارة والأزرار وأزرار الكمية معاً.
  // كانت الأزرار تختبر `=== 0` فبقي «أضف للسلة» مُفعّلاً تحت شارة «نفذت الكمية»
  const soldOut = isOutOfStock(product.stock);

  // خصم حقيقي فقط: سعر قديم مساوٍ للسعر أو أقل ليس تخفيضاً
  const hasDiscount = !!displayOldPrice && displayOldPrice > displayPrice;
  const discount = hasDiscount
    ? Math.round(((displayOldPrice! - displayPrice) / displayOldPrice!) * 100)
    : 0;


  return (
    <div className="product-detail-page">
      <div className="container">
        {/* Breadcrumb */}
        <nav className="breadcrumb">
          <Link to="/">الرئيسية</Link>
          <ChevronRight size={14} />
          <Link to="/products">المنتجات</Link>
          <ChevronRight size={14} />
          <Link to={`/products?category=${product.category}`}>
            {categoryName}
          </Link>
          <ChevronRight size={14} />
          <span>{product.name}</span>
        </nav>

        {/* Product Main Section */}
        <div className="product-main">
          {/* Image Gallery */}
          <div className="product-gallery">
            <div className="main-image">
              {discount > 0 && (
                <span className="discount-badge">-{discount}%</span>
              )}
              {product.featured && <span className="featured-badge">مميز</span>}
              <img
                src={displayImages[selectedImage] || PLACEHOLDER_IMAGE}
                onError={handleImageError}
                alt={product.name}
                // الصورة الرئيسية هي أكبر عنصر مرئي — نُحمّلها فوراً
                // بأولوية عالية بدل تأجيلها
                fetchPriority="high"
                decoding="async"
              />
            </div>
            {displayImages.length > 1 && (
              <div className="image-thumbnails">
                {displayImages.map((img, idx) => (
                  <button
                    key={idx}
                    className={`thumbnail ${idx === selectedImage ? "active" : ""}`}
                    onClick={() => setSelectedImage(idx)}
                  >
                    <img
                      src={img}
                      alt={`${product.name} ${idx + 1}`}
                      loading="lazy"
                      decoding="async"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Info */}
          <div className="product-info">
            <span className="product-category-tag">{categoryName}</span>
            <h1 className="product-title">{product.name}</h1>
            {product.nameEn && (
              <p className="product-name-en">{product.nameEn}</p>
            )}

            {/* Rating */}
            <div className="product-rating">
              {[...Array(5)].map((_, i) => (
                <Star
                  key={i}
                  size={18}
                  fill={i < 4 ? "#fbbf24" : "none"}
                  color="#fbbf24"
                />
              ))}
              <span className="rating-text">(لا توجد تقييمات بعد)</span>
            </div>

            {/* Price */}
            <div className="product-price-section">
              <span className="current-price">
                {formatPrice(displayPrice)}
              </span>
              {hasDiscount && (
                <>
                  <span className="old-price">
                    {formatPrice(displayOldPrice!)}
                  </span>
                  <span className="save-badge">
                    وفر {formatPrice(displayOldPrice! - displayPrice)}
                  </span>
                </>
              )}
            </div>

            {/* Stock Status */}
            <div
              className={`stock-status ${soldOut ? "out-of-stock" : "in-stock"}`}
            >
              {!soldOut ? (
                <>
                  <span className="status-dot"></span>
                  {isUnlimitedStock(product.stock)
                    ? "متوفر"
                    : `متوفر (${product.stock} وحدة)`}
                </>
              ) : (
                <>
                  <span className="status-dot"></span>
                  نفذت الكمية
                </>
              )}
            </div>

            {/* Variants Selection */}
            {product.hasVariants && product.variantTypes && product.variantTypes.length > 0 && (
              <div className="variants-selection">
                {product.variantTypes.map((variantType) => {
                  const isColorType = variantType.name === "اللون" || (variantType.name || "").toLowerCase() === "color";
                  
                  return (
                    <div key={variantType.name} className={`variant-group ${isColorType ? "color-group" : ""}`}>
                      <div className="variant-label">
                        {isColorType ? (
                          <>
                            <Palette size={16} />
                            <span className="color-title">اختر لونك المفضل</span>
                          </>
                        ) : (
                          <>
                            <Ruler size={16} />
                            <span>{variantType.name}:</span>
                          </>
                        )}
                        {selectedVariants[variantType.name] && (
                          <span className="selected-value">{selectedVariants[variantType.name]}</span>
                        )}
                      </div>
                      <div className={`variant-options-list ${isColorType ? "color-options" : ""}`}>
                        {variantType.options.map((option) => {
                          const isSelected = selectedVariants[variantType.name] === option.value;
                          
                          return (
                            <button
                              key={option.value}
                              className={`variant-option-btn ${isSelected ? "selected" : ""} ${isColorType && option.image ? "color-circle" : ""}`}
                              onClick={() => handleSelectVariant(variantType.name, option.value)}
                              title={option.value}
                            >
                              {isColorType && option.image ? (
                                <img
                                  src={option.image}
                                  alt={option.value}
                                  className="color-swatch"
                                  loading="lazy"
                                  decoding="async"
                                />
                              ) : (
                                <span className="option-text">{option.value}</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quantity & Add to Cart */}
            <div className="purchase-section">
              <div className="quantity-selector">
                <button
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  disabled={soldOut}
                >
                  <Minus size={18} />
                </button>
                <span>{quantity}</span>
                <button
                  onClick={() =>
                    setQuantity(Math.max(1, Math.min(product.stock, quantity + 1)))
                  }
                  disabled={soldOut}
                >
                  <Plus size={18} />
                </button>
              </div>

              <button
                className={`btn btn-primary btn-lg add-to-cart-main ${addedToCart ? "added" : ""}`}
                onClick={handleAddToCart}
                disabled={soldOut || (product.hasVariants && !allVariantsSelected)}
              >
                <ShoppingCart size={20} />
                {addedToCart ? "تمت الإضافة ✓" : product.hasVariants && !allVariantsSelected ? "اختر الخيارات" : "أضف للسلة"}
              </button>
            </div>

            {/* الشراء السريع — يتخطى السلة ويذهب مباشرة لإتمام الطلب */}
            <button
              className="btn btn-lg buy-now-main"
              onClick={handleBuyNow}
              disabled={soldOut || (product.hasVariants && !allVariantsSelected)}
            >
              <Zap size={20} />
              {product.hasVariants && !allVariantsSelected
                ? "اختر الخيارات أولاً"
                : "اشترِ الآن"}
            </button>

            {/* Action Buttons */}
            <div className="action-buttons">
              <button
                className={`action-btn-detail ${product && isInWishlist(product.id) ? "wishlisted" : ""}`}
                onClick={() => product && toggleWishlist(product.id)}
              >
                <Heart
                  size={18}
                  fill={
                    product && isInWishlist(product.id) ? "#ef4444" : "none"
                  }
                  color={
                    product && isInWishlist(product.id)
                      ? "#ef4444"
                      : "currentColor"
                  }
                />
                {product && isInWishlist(product.id)
                  ? "في المفضلة"
                  : "أضف للمفضلة"}
              </button>
              <button className="action-btn-detail" onClick={handleShare}>
                <Share2 size={18} />
                مشاركة
              </button>
            </div>

            {/* Features */}
            <div className="product-features">
              <div className="feature">
                <Truck size={20} />
                <div>
                  <strong>شحن سريع</strong>
                  <span>توصيل خلال 3-5 أيام</span>
                </div>
              </div>
              <div className="feature">
                <Shield size={20} />
                <div>
                  <strong>ضمان شامل</strong>
                  <span>ضمان على جميع المنتجات</span>
                </div>
              </div>
              <div className="feature">
                <RotateCcw size={20} />
                <div>
                  <strong>إرجاع مجاني</strong>
                  <span>خلال 14 يوم</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tabs Section */}
        <div className="product-tabs">
          <div className="tabs-header">
            <button
              className={`tab-btn ${activeTab === "description" ? "active" : ""}`}
              onClick={() => setActiveTab("description")}
            >
              الوصف
            </button>
            <button
              className={`tab-btn ${activeTab === "specs" ? "active" : ""}`}
              onClick={() => setActiveTab("specs")}
            >
              المواصفات
            </button>
            <button
              className={`tab-btn ${activeTab === "shipping" ? "active" : ""}`}
              onClick={() => setActiveTab("shipping")}
            >
              الشحن والإرجاع
            </button>
          </div>

          <div className="tab-content">
            {activeTab === "description" && (
              <div className="tab-description">
                {product.description ? (
                  <p style={{ whiteSpace: "pre-line" }}>
                    {cleanDescription(product.description)}
                  </p>
                ) : (
                  <p>لا يوجد وصف لهذا المنتج بعد.</p>
                )}
              </div>
            )}

            {activeTab === "specs" && (
              <div className="tab-specs">
                {product.specs && Object.keys(product.specs).length > 0 ? (
                  <table className="specs-table">
                    <tbody>
                      {Object.entries(product.specs).map(([key, value]) => (
                        <tr key={key}>
                          <td className="spec-key">{key}</td>
                          <td className="spec-value">{value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p>لا توجد مواصفات مضافة لهذا المنتج.</p>
                )}
              </div>
            )}

            {activeTab === "shipping" && (
              <div className="tab-shipping">
                <div className="shipping-info-block">
                  <h4>
                    <Truck size={18} /> الشحن
                  </h4>
                  <ul>
                    <li>التوصيل خلال 3-5 أيام عمل</li>
                    <li>شحن مجاني للطلبات فوق 200 ر.س</li>
                    <li>التوصيل لجميع مناطق المملكة</li>
                  </ul>
                </div>
                <div className="shipping-info-block">
                  <h4>
                    <RotateCcw size={18} /> سياسة الإرجاع
                  </h4>
                  <ul>
                    <li>إرجاع مجاني خلال 14 يوم من الاستلام</li>
                    <li>المنتج يجب أن يكون بحالته الأصلية</li>
                    <li>استرداد كامل المبلغ خلال 5 أيام عمل</li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <div className="related-products">
            <div className="section-header">
              <h2>منتجات ذات صلة</h2>
              <Link
                to={`/products?category=${product.category}`}
                className="view-all"
              >
                عرض الكل <ArrowRight size={18} />
              </Link>
            </div>
            <div className="products-grid">
              {relatedProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </div>
        )}
      </div>

      {showBuyNow && product && (
        <BuyNowModal
          product={buildCartProduct(product)}
          quantity={quantity}
          selectedVariants={
            Object.keys(selectedVariants).length > 0 ? selectedVariants : undefined
          }
          images={displayImages}
          onClose={() => setShowBuyNow(false)}
        />
      )}
    </div>
  );
};

export default ProductDetail;
