import type { CartItem, Category, Product } from "../types";

export interface ShippingSettings {
  freeShippingThreshold: number;
  defaultShippingCost: number;
  enableFreeShipping: boolean;
  estimatedDays?: string;
}

/**
 * تصنيفات رقمية معروفة لا تُشحن. تعمل كشبكة أمان حتى لو لم تُفعَّل علامة
 * `noShipping` على التصنيف من لوحة التحكم. المطابقة بالاسم، لذا العلامة
 * في التصنيف هي المصدر الموثوق — وهذه القائمة للحالة الافتراضية فقط.
 */
const DIGITAL_CATEGORY_NAMES = ["بطاقات الشحن", "البطاقات الرقمية"];

const normalize = (value: unknown) => String(value ?? "").trim().toLowerCase();

/**
 * المنتج يخزّن تصنيفه كمعرّف (من لوحة التحكم) أو كاسم (من مخازن)، فنُرجع
 * كائن التصنيف مطابقين الصيغتين معاً.
 */
export function resolveCategory(
  rawCategory: string | undefined,
  categories: Category[],
): Category | undefined {
  const wanted = normalize(rawCategory);
  if (!wanted) return undefined;

  return categories.find(
    (c) =>
      normalize(c.id) === wanted ||
      normalize(c.name) === wanted ||
      normalize(c.nameEn) === wanted,
  );
}

/** هل هذا المنتج رقمي (لا يحتاج شحناً)؟ */
export function isDigitalProduct(
  product: Pick<Product, "category"> | undefined,
  categories: Category[],
): boolean {
  if (!product) return false;

  const category = resolveCategory(product.category, categories);
  if (category?.noShipping) return true;

  // شبكة الأمان بالاسم: نطابق الاسم المُحلّل، أو النص الخام إن لم يُحلّ التصنيف
  const name = normalize(category?.name || product.category);
  return DIGITAL_CATEGORY_NAMES.some((n) => normalize(n) === name);
}

/**
 * الشحن يُلغى فقط إذا كانت السلة **كلها** منتجات رقمية. سلة مختلطة تحتوي
 * منتجاً مادياً واحداً تبقى قابلة للشحن — لأن ذلك المنتج يُشحن فعلاً.
 */
export function cartNeedsShipping(
  items: CartItem[],
  categories: Category[],
): boolean {
  if (items.length === 0) return true;
  return items.some((item) => !isDigitalProduct(item.product, categories));
}

/** تكلفة الشحن النهائية للسلة. */
export function calculateShipping(
  items: CartItem[],
  categories: Category[],
  settings: ShippingSettings,
  subtotal: number,
): number {
  if (!cartNeedsShipping(items, categories)) return 0;

  const qualifiesForFree =
    settings.enableFreeShipping && subtotal >= settings.freeShippingThreshold;

  return qualifiesForFree ? 0 : settings.defaultShippingCost;
}
