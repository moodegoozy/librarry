// ==================== Product Variants ====================

export interface ProductVariantOption {
  name: string; // مثل "أحمر", "أزرق", "L", "XL"
  value: string; // القيمة المخزنة
  image?: string; // صورة هذا الخيار (للألوان مثلاً)
  images?: string[]; // صور متعددة لهذا الخيار (من أمازون)
}

export interface ProductVariantType {
  name: string; // "اللون", "المقاس", "السعة"
  nameEn?: string; // "Color", "Size", "Capacity"
  options: ProductVariantOption[];
}

export interface ProductVariant {
  id: string;
  sku?: string;
  options: Record<string, string>; // { "اللون": "أحمر", "المقاس": "L" }
  price?: number; // سعر خاص لهذا المتغير
  oldPrice?: number;
  stock: number;
  images: string[]; // صور هذا المتغير
  supplierVariantId?: string; // معرف المتغير عند المورد
}

// ==================== Main Product ====================

export interface Product {
  id: string;
  name: string;
  nameEn: string;
  description: string;
  price: number;
  oldPrice?: number;
  category: string;
  subcategory?: string;
  images: string[];
  stock: number;
  featured: boolean;
  createdAt: Date;
  updatedAt: Date;
  specs?: Record<string, string>;
  
  // المتغيرات (الألوان، المقاسات، إلخ)
  hasVariants?: boolean;
  variantTypes?: ProductVariantType[]; // أنواع المتغيرات
  variants?: ProductVariant[]; // قائمة المتغيرات
  
  // حقول الدروبشيبينج
  supplierName?: string; // اسم المورد
  supplierPrice?: number; // سعر المورد (التكلفة)
  supplierUrl?: string; // رابط المنتج عند المورد
  externalId?: string; // معرف المنتج في API الخارجي
  profitMargin?: number; // هامش الربح (%)
  autoSync?: boolean; // مزامنة تلقائية مع المورد
  lastSyncAt?: Date; // آخر مزامنة

  // حقول موردي بوابة الموردين (/supplier) — تُعبّأ عند الاستيراد
  isSupplierProduct?: boolean; // منتج مصدره مورد مسجّل في البوابة
  supplierId?: string; // معرّف المورد (نفس معرّف مستخدمه)
  supplierProductId?: string; // المنتج الأصلي في supplierProducts

  // حقول CJ Dropshipping
  isCJProduct?: boolean; // هل هذا منتج من CJ
  cjProductId?: string; // معرف المنتج في CJ
  cjVariantId?: string; // معرف المتغير في CJ
  cjSku?: string; // SKU في CJ
  cjCategoryId?: string; // تصنيف CJ
  cjSourcePrice?: number; // سعر CJ بالدولار
  cjImageUrl?: string; // رابط صورة CJ الأصلية
  shipsToSA?: boolean; // هل يوفّر CJ شحناً للسعودية (false = مخفي عن المتجر)
  shipsToSAReason?: string; // سبب الإخفاء
  
  // حقول أمازون
  asin?: string;
  brand?: string;
  rating?: number;
  reviewCount?: number;
  features?: string[];
}

// أنواع CJ Dropshipping
export interface CJProduct {
  pid: string;
  productNameEn: string;
  productNameAr?: string;
  productSku: string;
  productImage: string;
  productWeight: number;
  productType: string;
  productUnit: string;
  sellPrice: number;
  categoryId: string;
  categoryName: string;
  sourceFrom: number;
  remark: string;
  createTime: string;
  variants: CJVariant[];
}

export interface CJVariant {
  vid: string;
  variantNameEn: string;
  variantSku: string;
  variantImage: string;
  variantStandard: string;
  variantPrice: number;
  variantVolume: number;
  variantWeight: number;
  variantKey: string;
  createTime: string;
}

export interface CJOrderItem {
  vid: string;
  quantity: number;
}

export interface CJOrderRequest {
  orderNumber: string;
  shippingZip: string;
  shippingCountryCode: string;
  shippingCountry: string;
  shippingProvince: string;
  shippingCity: string;
  shippingAddress: string;
  shippingCustomerName: string;
  shippingPhone: string;
  remark: string;
  fromCountryCode: string;
  logisticName: string;
  products: CJOrderItem[];
}

export interface CJSettings {
  apiKey: string;
  email: string; // بريد حساب CJ Dropshipping
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: Date;
  defaultMarkup: number; // نسبة الربح الافتراضية %
  usdToSar: number; // سعر تحويل الدولار إلى ريال
  autoForwardOrders: boolean; // إرسال الطلبات تلقائياً إلى CJ
  autoPayOrders?: boolean; // دفع الطلبات تلقائياً من رصيد CJ (يخصم فعلياً)
  defaultWarehouse: string; // المستودع الافتراضي (CN, US, TH, etc.)
  defaultLogistic: string; // شركة الشحن الافتراضية
}

export interface Category {
  id: string;
  name: string;
  nameEn: string;
  icon: string;
  image?: string;
  subcategories?: Subcategory[];
  order: number;
  /** تصنيف رقمي لا يُشحن (بطاقات الشحن مثلاً) — يُلغى الشحن إذا كانت السلة منه بالكامل */
  noShipping?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface Subcategory {
  id: string;
  name: string;
  nameEn: string;
}

export interface Order {
  id: string;
  userId: string;
  items: OrderItem[];
  total: number;
  status: "pending" | "processing" | "shipped" | "delivered" | "cancelled";
  shippingAddress: Address;
  paymentMethod: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderItem {
  productId: string;
  productName: string;
  quantity: number;
  price: number;
  image: string;
}

export interface Address {
  fullName: string;
  phone: string;
  city: string;
  district: string;
  street: string;
  building?: string;
  nationalAddress?: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string;
  role: "customer" | "admin" | "supplier";
  addresses: Address[];
  createdAt: Date;
}

// ==================== الموردون ====================

/** حالة حساب المورد. لا يدخل البوابة إلا `approved` */
export type SupplierStatus = "pending" | "approved" | "suspended" | "rejected";

/**
 * من يشحن للعميل:
 * - `direct`: المورد يشحن بنفسه، فيرى بيانات العميل ويُدخل رقم التتبع.
 * - `prepare`: المورد يجهّز فقط، فلا تُكتب بيانات العميل في طلبه أصلاً.
 */
export type SupplierShippingMode = "direct" | "prepare";

export interface Supplier {
  /** نفس معرّف المستخدم في Firebase Auth */
  id: string;
  companyName: string;
  ownerName: string;
  email: string;
  phone: string;
  city?: string;
  commercialRegistration?: string;
  iban?: string;
  status: SupplierStatus;
  shippingMode: SupplierShippingMode;
  /** ملاحظات الإدارة — لا تظهر للمورد */
  adminNotes?: string;
  rejectionReason?: string;
  /**
   * رصيد مرتجعات محمول: مرتجع سُجّل على طلب مدفوع سابقاً، يُخصم تلقائياً
   * من التسوية القادمة بدل أن يضيع.
   */
  carriedCredit?: number;
  createdAt: Date;
  updatedAt: Date;
  approvedAt?: Date;
}

/**
 * دورة حياة منتج المورد: مسودة ← مُرسل للمراجعة ← مستورد في المتجر (أو مرفوض).
 * المنتج المستورد يُقفل على المورد ما عدا المخزون والسعر.
 */
export type SupplierProductStatus =
  | "draft"
  | "submitted"
  | "imported"
  | "rejected";

export interface SupplierProduct {
  id: string;
  supplierId: string;
  /** نسخة من اسم المورد لعرض قائمة المراجعة بدون قراءات إضافية */
  supplierName?: string;
  name: string;
  nameEn?: string;
  description: string;
  images: string[];
  /** السعر الذي يطلبه المورد — أساس حساب ربح المتجر */
  supplierPrice: number;
  stock: number;
  sku?: string;
  category: string;
  subcategory?: string;
  specs?: Record<string, string>;
  status: SupplierProductStatus;
  rejectionReason?: string;
  /** معرّف المنتج في المتجر بعد الاستيراد */
  storeProductId?: string;
  /** سعر البيع الذي حدّدته الإدارة */
  storePrice?: number;
  createdAt: Date;
  updatedAt: Date;
}

export type SupplierOrderStatus =
  | "new"
  | "accepted"
  | "preparing"
  | "shipped"
  | "delivered"
  | "cancelled";

export interface SupplierOrderItem {
  productId: string;
  supplierProductId?: string;
  name: string;
  image?: string;
  quantity: number;
  /** سعر المورد وقت الطلب — لا يتأثر بتغيير السعر لاحقاً */
  supplierPrice: number;
  lineTotal: number;
  selectedVariants?: Record<string, string>;
}

/** بيانات العميل تُكتب فقط لموردي الشحن المباشر */
export interface SupplierOrderCustomer {
  name: string;
  phone: string;
  city?: string;
  district?: string;
  street?: string;
  building?: string;
  nationalAddress?: string;
  notes?: string;
}

/** مرتجع صنف من طلب مورد — يُنقص من مستحقه ويُعيد الكمية لمخزونه */
export interface SupplierReturnLine {
  productId: string;
  name: string;
  quantity: number;
  /** سعر المورد وقت الطلب × الكمية المرتجعة */
  amount: number;
  reason: string;
  at: Date;
}

/** حالة سداد مستحق الطلب للمورد */
export type SupplierSettlementStatus = "unpaid" | "paid";

export interface SupplierOrder {
  /** `${orderId}_${supplierId}` — معرّف ثابت يمنع تكرار الإرسال */
  id: string;
  orderId: string;
  supplierId: string;
  supplierName?: string;
  items: SupplierOrderItem[];
  /** مجموع مستحق المورد (أسعار المورد فقط، بلا ربح المتجر) */
  supplierTotal: number;
  status: SupplierOrderStatus;
  shippingMode: SupplierShippingMode;
  customer?: SupplierOrderCustomer;
  paymentMethod: string;
  paymentStatus?: string;
  trackingNumber?: string;
  trackingCompany?: string;
  supplierNote?: string;
  cancelReason?: string;
  createdAt: Date;
  updatedAt: Date;
  acceptedAt?: Date;
  shippedAt?: Date;
  deliveredAt?: Date;

  // ===== المال =====
  /** `unpaid` حتى تُصرف التسوية. الطلب غير المسلّم لا يُحتسب مستحقاً أصلاً */
  settlementStatus?: SupplierSettlementStatus;
  /** معرّف التسوية التي صُرف فيها هذا الطلب */
  payoutId?: string;
  paidOutAt?: Date;
  /** مجموع المرتجعات — يُخصم من مستحق الطلب */
  returnedAmount?: number;
  returns?: SupplierReturnLine[];

  // ===== الإلغاء بموافقة الإدارة =====
  /** المورد يطلب الإلغاء (نفاد مخزون مثلاً) والإدارة تقرّر */
  cancelRequest?: { reason: string; at: Date };
  /** من أكّد التسليم: المورد (شحن مباشر) أو الإدارة */
  deliveredBy?: "supplier" | "admin";
  /** من ألغى الطلب فعلياً */
  cancelledBy?: "supplier" | "admin";
}

/**
 * تسوية مستحقات: تحويل واحد يغطّي مجموعة طلبات مسلّمة.
 * ينشئها الخادم فقط (`supplierCreatePayout`) ويعلّم طلباتها `paid`.
 */
export interface SupplierPayout {
  id: string;
  supplierId: string;
  supplierName?: string;
  /** الطلبات المشمولة في هذه التسوية */
  orderIds: string[];
  ordersCount: number;
  /** مجموع مستحقات الطلبات قبل الخصم */
  grossAmount: number;
  /** مجموع المرتجعات المخصومة */
  returnsAmount: number;
  /** خصم/إضافة يدوية من الإدارة (سالب = خصم) */
  adjustment: number;
  adjustmentNote?: string;
  /** المبلغ المحوّل فعلاً = gross - returns + adjustment */
  netAmount: number;
  method: "bank" | "cash" | "other";
  /** رقم الحوالة أو مرجعها */
  reference?: string;
  note?: string;
  iban?: string;
  createdBy: string;
  createdAt: Date;
}

/** مؤشرات أداء المورد — محسوبة من طلباته، غير مخزّنة */
export interface SupplierPerformance {
  ordersCount: number;
  delivered: number;
  cancelled: number;
  /** نسبة الطلبات المسلّمة من كل ما وصله */
  fulfillmentRate: number;
  cancelRate: number;
  /** متوسط ساعات القبول من وصول الطلب */
  avgAcceptHours: number | null;
  /** متوسط ساعات الشحن من القبول */
  avgShipHours: number | null;
  /** طلبات متأخرة: لم تُشحن خلال مدة الاتفاق */
  lateCount: number;
  /** مستحق غير مدفوع */
  unpaidDue: number;
  /** مدفوع سابقاً */
  paidTotal: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selectedVariants?: Record<string, string>; // الخيارات المختارة (اللون، المقاس...)
}

export interface DashboardStats {
  totalRevenue: number;
  totalOrders: number;
  totalProducts: number;
  totalCustomers: number;
  recentOrders: Order[];
  monthlyRevenue: { month: string; revenue: number }[];
}
