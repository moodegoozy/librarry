import React, { useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { Filter, ChevronDown, Grid, List, Loader } from "lucide-react";
import ProductCard from "../../components/ProductCard/ProductCard";
import { useStore } from "../../store/useStore";
import "./Products.css";

const Products: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { products, categories, searchQuery, productsLoaded } = useStore();
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortBy, setSortBy] = useState("newest");
  const [showFilters, setShowFilters] = useState(false);

  const categoryParam = searchParams.get("category");
  const featuredParam = searchParams.get("featured");
  const searchParam = searchParams.get("search");

  // فلترة المنتجات
  let filteredProducts = [...products];

  // التصنيف قد يصل في الرابط كمعرّف أو كاسم عربي أو إنجليزي، والمنتج يخزّنه
  // كاسم. نبني قائمة المرادفات المقبولة للتصنيف المطلوب حتى تتطابق كل الحالات.
  const matchedCategory = categoryParam
    ? categories.find(
        (c) =>
          c.id === categoryParam ||
          c.name === categoryParam ||
          (c.nameEn || "").toLowerCase() === categoryParam.toLowerCase(),
      )
    : undefined;

  // فلتر حسب التصنيف
  if (categoryParam) {
    const aliases = new Set(
      [categoryParam, matchedCategory?.id, matchedCategory?.name, matchedCategory?.nameEn]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase()),
    );

    filteredProducts = filteredProducts.filter((p) =>
      aliases.has((p.category || "").toLowerCase()),
    );
  }

  // فلتر المنتجات المميزة
  if (featuredParam === "true") {
    filteredProducts = filteredProducts.filter((p) => p.featured);
  }

  // فلتر البحث
  const activeSearch = searchParam || searchQuery;
  if (activeSearch) {
    // منتجات المورّدين قد تصل بحقول ناقصة — الوصول المباشر يُسقط الصفحة
    const needle = activeSearch.toLowerCase();
    filteredProducts = filteredProducts.filter(
      (p) =>
        (p.name || "").toLowerCase().includes(needle) ||
        (p.nameEn || "").toLowerCase().includes(needle) ||
        (p.description || "").toLowerCase().includes(needle),
    );
  }

  // الترتيب
  switch (sortBy) {
    case "price-low":
      filteredProducts.sort((a, b) => a.price - b.price);
      break;
    case "price-high":
      filteredProducts.sort((a, b) => b.price - a.price);
      break;
    case "name":
      filteredProducts.sort((a, b) => a.name.localeCompare(b.name, "ar"));
      break;
    case "newest":
    default:
      filteredProducts.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
  }

  const getPageTitle = () => {
    if (featuredParam === "true") return "عروض اليوم";
    if (categoryParam) return matchedCategory?.name || categoryParam;
    if (activeSearch) return `نتائج البحث: ${activeSearch}`;
    return "جميع المنتجات";
  };

  return (
    <div className="products-page">
      <div className="container">
        {/* Page Header */}
        <div className="page-header" data-reveal>
          <h1>{getPageTitle()}</h1>
          <p>{filteredProducts.length} منتج</p>
        </div>

        {/* Toolbar */}
        <div className="products-toolbar">
          <button
            className="filter-toggle"
            onClick={() => setShowFilters(!showFilters)}
          >
            <Filter size={18} />
            الفلاتر
          </button>

          <div className="toolbar-right">
            {/* Sort */}
            <div className="sort-select">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="newest">الأحدث</option>
                <option value="price-low">السعر: من الأقل للأعلى</option>
                <option value="price-high">السعر: من الأعلى للأقل</option>
                <option value="name">الاسم</option>
              </select>
              <ChevronDown size={16} />
            </div>

            {/* View Mode */}
            <div className="view-modes">
              <button
                className={viewMode === "grid" ? "active" : ""}
                onClick={() => setViewMode("grid")}
              >
                <Grid size={18} />
              </button>
              <button
                className={viewMode === "list" ? "active" : ""}
                onClick={() => setViewMode("list")}
              >
                <List size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* Filters Sidebar */}
        {showFilters && (
          <div className="filters-sidebar">
            <h3>التصنيفات</h3>
            <ul className="category-list">
              <li>
                <Link to="/products" className={!categoryParam ? "active" : ""}>
                  جميع المنتجات
                </Link>
              </li>
              {categories.map((cat) => (
                <li key={cat.id}>
                  <Link
                    to={`/products?category=${cat.id}`}
                    className={categoryParam === cat.id ? "active" : ""}
                  >
                    {cat.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Products Grid */}
        {!productsLoaded ? (
          <div className="no-products" style={{ textAlign: 'center', padding: '60px 20px' }}>
            <Loader size={36} className="spinning" />
            <p>جاري تحميل المنتجات...</p>
          </div>
        ) : filteredProducts.length > 0 ? (
          <div className={`products-grid ${viewMode}`}>
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="no-products">
            <p>لا توجد منتجات</p>
            {categoryParam && (
              <Link to="/products" className="btn btn-primary">
                عرض جميع المنتجات
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default Products;
