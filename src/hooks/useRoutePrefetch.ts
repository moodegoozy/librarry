import { useEffect } from "react";

/**
 * تحميل مسبق لصفحات التنقّل.
 *
 * الصفحات مقسّمة إلى حزم منفصلة تُحمَّل عند الضغط، فيظهر تأخير محسوس بين
 * الضغط وظهور الصفحة. هنا نبدأ تحميل حزمة الصفحة بمجرد **مرور المؤشر**
 * على رابطها (أو لمسه في الجوال)، فتكون جاهزة لحظة الضغط.
 *
 * كل مسار يُحمَّل مرة واحدة، والفشل يُتجاهل لأن التحميل المسبق تحسين لا
 * وظيفة — الضغط سيُحمّلها عادةً على أي حال.
 */

// مطابقة المسار بحزمته. نستخدم دوال import ديناميكية ليتعرّف عليها
// المُجمِّع ويُنشئ الحزم نفسها المستخدمة في التوجيه.
const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {
  "/": () => import("../pages/Home/Home"),
  "/products": () => import("../pages/Products/Products"),
  "/product": () => import("../pages/ProductDetail/ProductDetail"),
  "/cart": () => import("../pages/Cart/Cart"),
  "/checkout": () => import("../pages/Checkout/Checkout"),
  "/account": () => import("../pages/Account/Account"),
  "/login": () => import("../pages/Login/Login"),
  "/register": () => import("../pages/Register/Register"),
  "/contact": () => import("../pages/Contact/Contact"),
  "/about": () => import("../pages/About/About"),
};

const prefetched = new Set<string>();

function prefetch(pathname: string): void {
  // نطابق أطول بادئة: /product/123 → /product
  const key = Object.keys(ROUTE_LOADERS)
    .filter((k) => k !== "/" && pathname.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];

  const route = key || (pathname === "/" ? "/" : "");
  if (!route || prefetched.has(route)) return;

  prefetched.add(route);
  ROUTE_LOADERS[route]?.().catch(() => {
    // فشل التحميل المسبق غير مهم — نسمح بإعادة المحاولة عند الضغط
    prefetched.delete(route);
  });
}

export function useRoutePrefetch(): void {
  useEffect(() => {
    // اتصال بطيء أو وضع توفير البيانات: لا نُحمّل ما قد لا يُستخدم
    const conn = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;

    if (conn?.saveData) return;
    if (conn?.effectiveType && /2g/.test(conn.effectiveType)) return;

    const handler = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const link = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link) return;

      const href = link.getAttribute("href") || "";
      // روابط داخلية فقط
      if (!href.startsWith("/") || href.startsWith("//")) return;

      prefetch(href);
    };

    // mouseover للفأرة، و touchstart للجوال قبل اكتمال الضغط
    document.addEventListener("mouseover", handler, { passive: true });
    document.addEventListener("touchstart", handler, { passive: true });

    return () => {
      document.removeEventListener("mouseover", handler);
      document.removeEventListener("touchstart", handler);
    };
  }, []);
}

export default useRoutePrefetch;
