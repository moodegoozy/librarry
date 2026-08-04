import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { Filter, ChevronDown, Grid, List, Loader } from "lucide-react";
import ProductCard from "../../components/ProductCard/ProductCard";
import { useStore } from "../../store/useStore";
import { getProductsPage } from "../../services/firestore";
import { resolveCategory } from "../../utils/shipping";
import type { Product } from "../../types";
import "./Products.css";

const PAGE_SIZE = 24;

/**
 * البحث والترتيب بالسعر/الاسم يحتاجان المجموعة كاملة، فنسحبها على دفعات
 * كبيرة. مع فلتر التصنيف تكون المجموعة صغيرة أصلاً لأن التصفية على الخادم.
 */
const loadAllMatching = async (options: {
  categoryAliases?: string[];
  featuredOnly?: boolean;
}): Promise<Product[]> => {
  const all: Product[] = [];
  let cursor = null as Awaited<ReturnType<typeof getProductsPage>>["cursor"];

  // حد أعلى للأمان حتى لا ندور بلا نهاية لو تغيّرت البيانات أثناء السحب
  for (let guard = 0; guard < 40; guard++) {
    const page = await getProductsPage({ ...options, pageSize: 200, cursor });
    all.push(...page.products);
    if (!page.hasMore || !page.cursor) break;
    cursor = page.cursor;
  }

  return all;
};

const Products: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { categories, searchQuery } = useStore();
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortBy, setSortBy] = useState("newest");
  const [showFilters, setShowFilters] = useState(false);

  const categoryParam = searchParams.get("category");
  const featuredParam = searchParams.get("featured");
  const searchParam = searchParams.get("search");
  const activeSearch = searchParam || searchQuery;

  const [items, setItems] = useState<Product[]>([]);
  const [cursor, setCursor] = useState<
    Awaited<ReturnType<typeof getProductsPage>>["cursor"]
  >(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // التصنيف يصل كمعرّف أو اسم عربي أو إنجليزي، والمنتج يخزّنه بإحدى الصيغتين،
  // فنمرر كل المرادفات للخادم ليطابقها جميعاً.
  const matchedCategory = categoryParam
    ? resolveCategory(categoryParam, categories)
    : undefined;

  const categoryAliases = useMemo(() => {
    if (!categoryParam) return undefined;
    return [
      ...new Set(
        [
          categoryParam,
          matchedCategory?.id,
          matchedCategory?.name,
          matchedCategory?.nameEn,
        ].filter((v): v is string => Boolean(v)),
      ),
    ];
  }, [categoryParam, matchedCategory?.id, matchedCategory?.name, matchedCategory?.nameEn]);

  const featuredOnly = featuredParam === "true";

  // الترتيب الافتراضي (الأحدث) يعمل بالصفحات. البحث أو ترتيب مختلف يحتاجان
  // المجموعة كاملة، فنسحبها مرة واحدة عندها فقط.
  const needsFullSet = Boolean(activeSearch) || sortBy !== "newest";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const run = async () => {
      try {
        if (needsFullSet) {
          const all = await loadAllMatching({ categoryAliases, featuredOnly });
          if (cancelled) return;
          setItems(all);
          setCursor(null);
          setHasMore(false);
        } else {
          const page = await getProductsPage({
            pageSize: PAGE_SIZE,
            categoryAliases,
            featuredOnly,
          });
          if (cancelled) return;
          setItems(page.products);
          setCursor(page.cursor);
          setHasMore(page.hasMore);
        }
      } catch (error) {
        console.error("Error loading products:", error);
        if (!cancelled) {
          setItems([]);
          setHasMore(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [categoryAliases, featuredOnly, needsFullSet]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || !cursor) return;
    setLoadingMore(true);
    try {
      const page = await getProductsPage({
        pageSize: PAGE_SIZE,
        categoryAliases,
        featuredOnly,
        cursor,
      });
      setItems((prev) => [...prev, ...page.products]);
      setCursor(page.cursor);
      setHasMore(page.hasMore);
    } catch (error) {
      console.error("Error loading more products:", error);
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, cursor, categoryAliases, featuredOnly]);

  // تحميل تلقائي عند الاقتراب من نهاية القائمة
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "400px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  // البحث والترتيب يعملان على ما تم تحميله (وهو المجموعة كاملة في هذه الحالة)
  const visibleProducts = useMemo(() => {
    let result = items;

    if (activeSearch) {
      const needle = activeSearch.toLowerCase();
      result = result.filter(
        (p) =>
          (p.name || "").toLowerCase().includes(needle) ||
          (p.nameEn || "").toLowerCase().includes(needle) ||
          (p.description || "").toLowerCase().includes(needle),
      );
    }

    if (sortBy === "newest") return result;

    const sorted = [...result];
    switch (sortBy) {
      case "price-low":
        sorted.sort((a, b) => a.price - b.price);
        break;
      case "price-high":
        sorted.sort((a, b) => b.price - a.price);
        break;
      case "name":
        sorted.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
        break;
    }
    return sorted;
  }, [items, activeSearch, sortBy]);

  const getPageTitle = () => {
    if (featuredOnly) return "عروض اليوم";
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
          <p>
            {visibleProducts.length} منتج
            {hasMore && !loading ? "+" : ""}
          </p>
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
        {loading ? (
          <div
            className="no-products"
            style={{ textAlign: "center", padding: "60px 20px" }}
          >
            <Loader size={36} className="spinning" />
            <p>جاري تحميل المنتجات...</p>
          </div>
        ) : visibleProducts.length > 0 ? (
          <>
            <div className={`products-grid ${viewMode}`}>
              {visibleProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            <div ref={sentinelRef} />

            {hasMore && (
              <div style={{ textAlign: "center", padding: "32px 0" }}>
                <button
                  className="btn btn-primary"
                  onClick={loadMore}
                  disabled={loadingMore}
                >
                  {loadingMore ? "جاري التحميل..." : "عرض المزيد"}
                </button>
              </div>
            )}
          </>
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
