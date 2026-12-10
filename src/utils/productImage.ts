import type { SyntheticEvent } from "react";

/**
 * الصورة البديلة ومعالج فشل التحميل.
 *
 * أكثر صور الكتالوج مرتبطة بروابط خارجية (CJ وم5زن)، والرابط قد يتغيّر
 * أو يُحجب من مصدره — فتظهر أيقونة صورة مكسورة للعميل. البديل هنا ملف
 * حقيقي في public/ (كان الكود يشير إلى placeholder.jpg غير الموجود).
 */
export const PLACEHOLDER_IMAGE = "/placeholder.svg";

/** يُبدّل الصورة الفاشلة بالبديلة مرة واحدة فقط — حتى لا تدور الحلقة */
export const handleImageError = (e: SyntheticEvent<HTMLImageElement>): void => {
  const img = e.currentTarget;

  if (img.dataset.imgFallback === "1") return;

  img.dataset.imgFallback = "1";
  img.src = PLACEHOLDER_IMAGE;
};
