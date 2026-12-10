import React, { useEffect, useState, lazy, Suspense } from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./config/firebase";
import {
  getUserById,
  createOrUpdateUser,
  subscribeToCategories,
} from "./services/firestore";
import { useStore } from "./store/useStore";

// Layouts (loaded immediately - small components)
import Header from "./components/Header/Header";
import Footer from "./components/Footer/Footer";
import CartToast from "./components/CartToast/CartToast";

const lazyWithRetry = <T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  chunkKey: string,
) =>
  lazy(async () => {
    const storageKey = `lazy-retry:${chunkKey}`;

    try {
      const module = await importer();
      sessionStorage.removeItem(storageKey);
      return module;
    } catch (error) {
      const alreadyRetried = sessionStorage.getItem(storageKey) === "1";

      if (!alreadyRetried) {
        sessionStorage.setItem(storageKey, "1");
        window.location.reload();
      }

      throw error;
    }
  });

// Lazy loaded components
const DashboardLayout = lazyWithRetry(
  () => import("./components/DashboardLayout/DashboardLayout"),
  "DashboardLayout",
);

// Store Pages - Lazy Loaded
const Home = lazyWithRetry(() => import("./pages/Home/Home"), "Home");
const Cart = lazyWithRetry(() => import("./pages/Cart/Cart"), "Cart");
const Checkout = lazyWithRetry(
  () => import("./pages/Checkout/Checkout"),
  "Checkout",
);
const Login = lazyWithRetry(() => import("./pages/Login/Login"), "Login");
const Register = lazyWithRetry(
  () => import("./pages/Register/Register"),
  "Register",
);
const ProductsPage = lazyWithRetry(
  () => import("./pages/Products/Products"),
  "ProductsPage",
);
const ProductDetail = lazyWithRetry(
  () => import("./pages/ProductDetail/ProductDetail"),
  "ProductDetail",
);
const Account = lazyWithRetry(() => import("./pages/Account/Account"), "Account");
const Contact = lazyWithRetry(() => import("./pages/Contact/Contact"), "Contact");
const About = lazyWithRetry(() => import("./pages/About/About"), "About");
const ForgotPassword = lazyWithRetry(
  () => import("./pages/ForgotPassword/ForgotPassword"),
  "ForgotPassword",
);
const NotFound = lazyWithRetry(
  () => import("./pages/NotFound/NotFound"),
  "NotFound",
);
const Privacy = lazyWithRetry(() => import("./pages/Legal/Privacy"), "Privacy");
const Shipping = lazyWithRetry(() => import("./pages/Legal/Shipping"), "Shipping");
const Returns = lazyWithRetry(() => import("./pages/Legal/Returns"), "Returns");
const FAQ = lazyWithRetry(() => import("./pages/Legal/FAQ"), "FAQ");

// Dashboard Pages - Lazy Loaded
const DashboardHome = lazyWithRetry(
  () => import("./pages/Dashboard/DashboardHome"),
  "DashboardHome",
);
const Products = lazyWithRetry(
  () => import("./pages/Dashboard/Products"),
  "DashboardProducts",
);
const Categories = lazyWithRetry(
  () => import("./pages/Dashboard/Categories"),
  "Categories",
);
const Orders = lazyWithRetry(() => import("./pages/Dashboard/Orders"), "Orders");
const Customers = lazyWithRetry(
  () => import("./pages/Dashboard/Customers"),
  "Customers",
);
const Analytics = lazyWithRetry(
  () => import("./pages/Dashboard/Analytics"),
  "Analytics",
);
const Settings = lazyWithRetry(
  () => import("./pages/Dashboard/Settings"),
  "Settings",
);
const Messages = lazyWithRetry(
  () => import("./pages/Dashboard/Messages"),
  "Messages",
);
const CJProducts = lazyWithRetry(
  () => import("./pages/Dashboard/CJProducts"),
  "CJProducts",
);
const CJOrders = lazyWithRetry(
  () => import("./pages/Dashboard/CJOrders"),
  "CJOrders",
);
const CJSettings = lazyWithRetry(
  () => import("./pages/Dashboard/CJSettings"),
  "CJSettings",
);
const YakkyofyProducts = lazyWithRetry(
  () => import("./pages/Dashboard/YakkyofyProducts"),
  "YakkyofyProducts",
);
const YakkyofyOrders = lazyWithRetry(
  () => import("./pages/Dashboard/YakkyofyOrders"),
  "YakkyofyOrders",
);
const YakkyofySettings = lazyWithRetry(
  () => import("./pages/Dashboard/YakkyofySettings"),
  "YakkyofySettings",
);
const M5aznSettings = lazyWithRetry(
  () => import("./pages/Dashboard/M5aznSettings"),
  "M5aznSettings",
);
const Suppliers = lazyWithRetry(
  () => import("./pages/Dashboard/Suppliers"),
  "Suppliers",
);
const SupplierDetail = lazyWithRetry(
  () => import("./pages/Dashboard/SupplierDetail"),
  "SupplierDetail",
);
const SupplierProductsReview = lazyWithRetry(
  () => import("./pages/Dashboard/SupplierProductsReview"),
  "SupplierProductsReview",
);
const SupplierOrdersAdmin = lazyWithRetry(
  () => import("./pages/Dashboard/SupplierOrdersAdmin"),
  "SupplierOrdersAdmin",
);

// بوابة الموردين — مسارات منفصلة تماماً عن المتجر ولوحة التحكم
const SupplierLayout = lazyWithRetry(
  () => import("./components/SupplierLayout/SupplierLayout"),
  "SupplierLayout",
);
const SupplierLogin = lazyWithRetry(
  () => import("./pages/Supplier/SupplierLogin"),
  "SupplierLogin",
);
const SupplierHome = lazyWithRetry(
  () => import("./pages/Supplier/SupplierHome"),
  "SupplierHome",
);
const SupplierProducts = lazyWithRetry(
  () => import("./pages/Supplier/SupplierProducts"),
  "SupplierProducts",
);
const SupplierOrders = lazyWithRetry(
  () => import("./pages/Supplier/SupplierOrders"),
  "SupplierOrders",
);
const SupplierProfile = lazyWithRetry(
  () => import("./pages/Supplier/SupplierProfile"),
  "SupplierProfile",
);
const SupplierPayouts = lazyWithRetry(
  () => import("./pages/Supplier/SupplierPayouts"),
  "SupplierPayouts",
);

// Hooks
import useScrollReveal from "./hooks/useScrollReveal";
import useRoutePrefetch from "./hooks/useRoutePrefetch";

// Styles
import "./styles/globals.css";
import "./styles/premium.css";
import "./styles/pages-premium.css";

// Loading Spinner Component
const PageLoader: React.FC = () => (
  <div
    style={{
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      height: "50vh",
      fontSize: "16px",
      color: "var(--gray)",
    }}
  >
    <div
      style={{
        width: "40px",
        height: "40px",
        border: "3px solid #f3f3f3",
        borderTop: "3px solid var(--primary)",
        borderRadius: "50%",
        animation: "spin 0.8s linear infinite",
      }}
    />
  </div>
);

// Store Layout Component
const StoreLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>
    <Header />
    <main style={{ minHeight: "60vh" }}>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </main>
    <Footer />
    <CartToast />
  </>
);

const App: React.FC = () => {
  const { setUser, setCategories } = useStore();
  const [loading, setLoading] = useState(true);

  // محرّك الظهور التدريجي عند التمرير (يعمل لكل الصفحات تلقائياً)
  useScrollReveal();

  // تحميل صفحة الرابط مسبقاً عند مرور المؤشر عليه — يجعل التنقّل فورياً
  useRoutePrefetch();

  // التصنيفات فقط — قائمة صغيرة تحتاجها كل الصفحات. المنتجات لم تعد تُحمَّل
  // مركزياً: كل صفحة تجلب ما تعرضه، ولوحة التحكم تشترك في الكتالوج كاملاً.
  useEffect(() => {
    const unsubCategories = subscribeToCategories((categories) =>
      setCategories(categories),
    );
    return () => unsubCategories();
  }, [setCategories]);

  // الحفاظ على جلسة المستخدم عند تحديث الصفحة
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          // جلب بيانات المستخدم من Firestore
          let userData = await getUserById(firebaseUser.uid);

          if (!userData) {
            // إنشاء مستخدم جديد إذا لم يكن موجود
            userData = {
              id: firebaseUser.uid,
              email: firebaseUser.email || "",
              name: firebaseUser.displayName || "مستخدم",
              role: "customer",
              addresses: [],
              createdAt: new Date(),
            };
            await createOrUpdateUser(userData);
          }

          setUser(userData);
        } else {
          setUser(null);
        }
      } catch (error) {
        // فشل قراءة/إنشاء بيانات المستخدم (خطأ شبكة مثلاً) — لا نُبقي التطبيق عالقاً على التحميل،
        // ونُبقي المستخدم مسجّلاً بالحد الأدنى من البيانات حتى لا ينكسر تسجيل الدخول
        console.error("Auth state resolution error:", error);
        if (firebaseUser) {
          setUser({
            id: firebaseUser.uid,
            email: firebaseUser.email || "",
            name: firebaseUser.displayName || "مستخدم",
            role: "customer",
            addresses: [],
            createdAt: new Date(),
          });
        } else {
          setUser(null);
        }
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [setUser]);

  // شاشة التحميل
  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: "100vh",
          fontSize: "18px",
          color: "var(--gray)",
        }}
      >
        جاري التحميل...
      </div>
    );
  }

  return (
    <Router>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Auth Routes */}
          <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        {/* Dashboard Routes */}
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<DashboardHome />} />
          <Route path="products" element={<Products />} />
          <Route path="categories" element={<Categories />} />
          <Route path="orders" element={<Orders />} />
          <Route path="customers" element={<Customers />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="settings" element={<Settings />} />
          <Route path="messages" element={<Messages />} />
          <Route path="cj-products" element={<CJProducts />} />
          <Route path="cj-orders" element={<CJOrders />} />
          <Route path="cj-settings" element={<CJSettings />} />
          <Route path="yakkyofy-products" element={<YakkyofyProducts />} />
          <Route path="yakkyofy-orders" element={<YakkyofyOrders />} />
          <Route path="yakkyofy-settings" element={<YakkyofySettings />} />
          <Route path="m5azn-settings" element={<M5aznSettings />} />
          <Route path="suppliers" element={<Suppliers />} />
          <Route path="suppliers/:id" element={<SupplierDetail />} />
          <Route path="supplier-products" element={<SupplierProductsReview />} />
          <Route path="supplier-orders" element={<SupplierOrdersAdmin />} />
        </Route>

        {/* بوابة الموردين */}
        <Route path="/supplier/login" element={<SupplierLogin />} />
        <Route path="/supplier" element={<SupplierLayout />}>
          <Route index element={<SupplierHome />} />
          <Route path="products" element={<SupplierProducts />} />
          <Route path="orders" element={<SupplierOrders />} />
          <Route path="payouts" element={<SupplierPayouts />} />
          <Route path="profile" element={<SupplierProfile />} />
        </Route>

        {/* Store Routes */}
        <Route
          path="/"
          element={
            <StoreLayout>
              <Home />
            </StoreLayout>
          }
        />
        <Route
          path="/cart"
          element={
            <StoreLayout>
              <Cart />
            </StoreLayout>
          }
        />
        <Route path="/checkout" element={<Checkout />} />
        <Route
          path="/products"
          element={
            <StoreLayout>
              <ProductsPage />
            </StoreLayout>
          }
        />
        <Route
          path="/product/:id"
          element={
            <StoreLayout>
              <ProductDetail />
            </StoreLayout>
          }
        />
        <Route path="/account" element={<Account />} />
        <Route path="/wishlist" element={<Account />} />
        <Route
          path="/contact"
          element={
            <StoreLayout>
              <Contact />
            </StoreLayout>
          }
        />
        <Route
          path="/about"
          element={
            <StoreLayout>
              <About />
            </StoreLayout>
          }
        />

        {/* Legal Pages */}
        <Route
          path="/privacy"
          element={
            <StoreLayout>
              <Privacy />
            </StoreLayout>
          }
        />
        <Route
          path="/shipping"
          element={
            <StoreLayout>
              <Shipping />
            </StoreLayout>
          }
        />
        <Route
          path="/returns"
          element={
            <StoreLayout>
              <Returns />
            </StoreLayout>
          }
        />
        <Route
          path="/faq"
          element={
            <StoreLayout>
              <FAQ />
            </StoreLayout>
          }
        />

        {/* 404 */}
        <Route
          path="*"
          element={
            <StoreLayout>
              <NotFound />
            </StoreLayout>
          }
        />
        </Routes>
      </Suspense>
    </Router>
  );
};

export default App;
