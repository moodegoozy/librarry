/**
 * استيراد منتجات المورد من ملف Excel أو CSV.
 *
 * المنطق هنا خالٍ من React ومن Firestore: يحوّل صفوف الملف إلى منتجات
 * صالحة + أخطاء مفهومة لكل صف، فالشاشة تعرض النتيجة والمورد يصحّح قبل الحفظ.
 */
import type { Category } from "../types";
import { UNLIMITED_STOCK } from "./stock";

/** أقصى عدد صفوف في الملف الواحد — حماية من ملف ضخم بالخطأ */
export const MAX_IMPORT_ROWS = 500;

export interface ParsedProduct {
  name: string;
  nameEn: string;
  description: string;
  supplierPrice: number;
  stock: number;
  sku: string;
  category: string;
  images: string[];
}

export interface ParsedRow {
  /** رقم الصف كما يراه المورد في Excel (يشمل صف العناوين) */
  rowNumber: number;
  product?: ParsedProduct;
  errors: string[];
  warnings: string[];
}

type Field = keyof ParsedProduct;

/** عناوين الأعمدة المقبولة — عربية وإنجليزية، ليقبل الملف أياً كان مصدره */
const COLUMN_ALIASES: Record<Field, string[]> = {
  // name_ar / name_en / description_ar / categories: أعمدة ملف التصدير من زد كما هو
  name: ["اسم المنتج", "الاسم", "المنتج", "name", "product", "product name", "title", "name_ar"],
  nameEn: [
    "الاسم بالانجليزي",
    "الاسم الانجليزي",
    "الاسم بالإنجليزي",
    "nameen",
    "name en",
    "english name",
    "name_en",
  ],
  description: ["الوصف", "التفاصيل", "description", "details", "desc", "description_ar"],
  supplierPrice: [
    "سعرك",
    "السعر",
    "سعر المورد",
    "سعرالمورد",
    "التكلفة",
    "price",
    "supplier price",
    "supplierprice",
    "cost",
  ],
  stock: [
    "الكمية",
    "المخزون",
    "الكمية المتوفرة",
    "stock",
    "quantity",
    "qty",
    "كمية",
  ],
  sku: ["رمز المنتج", "الرمز", "رقم المنتج", "sku", "code", "barcode"],
  category: ["التصنيف", "القسم", "الفئة", "category", "section", "categories"],
  images: [
    "روابط الصور",
    "رابط الصورة",
    "الصور",
    "الصورة",
    "images",
    "image",
    "image url",
    "images urls",
    "photo",
  ],
};

/** العناوين التي يُنشأ بها ملف القالب */
export const TEMPLATE_HEADERS = [
  "اسم المنتج",
  "الاسم بالانجليزي",
  "الوصف",
  "سعرك",
  "الكمية",
  "رمز المنتج",
  "التصنيف",
  "روابط الصور",
];

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** يحوّل الأرقام العربية/الفارسية إلى لاتينية حتى تُقرأ الأسعار المكتوبة يدوياً */
const normalizeDigits = (value: string): string =>
  value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const arabic = ARABIC_DIGITS.indexOf(digit);
    if (arabic > -1) return String(arabic);
    return String(PERSIAN_DIGITS.indexOf(digit));
  });

/** توحيد العنوان للمقارنة: بلا مسافات زائدة ولا تشكيل ولا همزات مختلفة */
const normalizeHeader = (value: unknown): string =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[ً-ْ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ");

const normalizedAliases: Record<Field, string[]> = Object.fromEntries(
  Object.entries(COLUMN_ALIASES).map(([field, aliases]) => [
    field,
    aliases.map(normalizeHeader),
  ]),
) as Record<Field, string[]>;

/** يربط كل عمود في الملف بالحقل الذي يقابله */
export function mapHeaders(headerRow: unknown[]): Partial<Record<Field, number>> {
  const map: Partial<Record<Field, number>> = {};

  headerRow.forEach((cell, index) => {
    const header = normalizeHeader(cell);
    if (!header) return;

    for (const [field, aliases] of Object.entries(normalizedAliases)) {
      if (map[field as Field] !== undefined) continue;
      if (aliases.includes(header)) {
        map[field as Field] = index;
        return;
      }
    }
  });

  return map;
}

const toNumber = (value: unknown): number | null => {
  if (typeof value === "number") return isFinite(value) ? value : null;

  const raw = normalizeDigits(String(value ?? "")).replace(/[٬,\s]/g, "").trim();
  // الإشارة تُقرأ قبل التنظيف، وإلا صار "-10" عشرة موجبة ومرّ سعر خاطئ
  const negative = raw.startsWith("-") || raw.startsWith("−");
  const cleaned = raw.replace(/[^\d.]/g, "");

  if (!cleaned) return null;
  const parsed = Number(cleaned);
  if (!isFinite(parsed)) return null;

  return negative ? -parsed : parsed;
};

/**
 * مفتاح مقارنة الكلمة: بعد توحيد الحروف تُحذف كل علامة ترقيم ومسافة وتطويل
 * («Infinite.» و« unlimited! » و«غيرمحدود» و«غير  محدود» كلها كلمةٌ واحدة).
 * `normalizeHeader` وحده يقصّ المسافات قبل أن يحوّل النقطة إلى مسافة، فكانت
 * «Infinite.» تبقى «infinite » ولا تطابق.
 */
const wordKey = (value: unknown): string =>
  normalizeHeader(value)
    .replace(/ـ/g, "")
    .replace(/[^\p{L}\p{N}∞]+/gu, "");

/**
 * كلماتٌ تعني «كمية مفتوحة»: زد يصدّر `infinite` لمنتجٍ لا يتتبّع مخزونه. كانت تُقرأ
 * «فارغة» فتُسجَّل صفراً ويُعطَّل البيع.
 */
const UNLIMITED_WORDS = new Set(
  [
    "infinite",
    "infinity",
    "unlimited",
    "∞",
    "غير محدود",
    "غير محدودة",
    "غير محدوده",
    "غيرمحدود",
    "لا محدود",
    "لا محدودة",
    "لا نهائي",
    "لانهائي",
    "لا نهائية",
    "مفتوح",
    "مفتوحة",
  ].map(wordKey),
);

const isUnlimitedWord = (value: unknown): boolean =>
  value === Infinity ||
  (typeof value === "string" && UNLIMITED_WORDS.has(wordKey(value)));

const toText = (value: unknown, max = 500): string =>
  String(value ?? "").trim().slice(0, max);

/** يقبل الروابط مفصولة بفاصلة أو شرطة عمودية أو سطر جديد */
const parseImages = (value: unknown): { images: string[]; invalid: number } => {
  const parts = String(value ?? "")
    .split(/[,|\n;]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const images = parts.filter((part) => /^https?:\/\/\S+$/i.test(part));
  return { images, invalid: parts.length - images.length };
};

/**
 * يطابق التصنيف المكتوب (اسم أو معرّف) بتصنيفات المتجر.
 *
 * عمود `categories` في ملف زد قد يحمل أكثر من تصنيف («شواحن، إكسسوارات»): نجرّب
 * النص كاملاً أولاً (فاسمٌ فيه «/» يبقى يطابق)، ثم كل جزءٍ بترتيبه، ونأخذ أول ما
 * يطابق تصنيفاً في المتجر.
 */
const matchCategory = (
  value: unknown,
  categories: Category[],
): string | null => {
  const whole = String(value ?? "");
  const candidates = [whole, ...whole.split(/[,،|/;]/)]
    .map(normalizeHeader)
    .filter(Boolean);

  for (const wanted of candidates) {
    const found = categories.find(
      (category) =>
        normalizeHeader(category.id) === wanted ||
        normalizeHeader(category.name) === wanted ||
        normalizeHeader(category.nameEn) === wanted,
    );
    if (found) return found.id;
  }

  return null;
};

/**
 * يحوّل صفوف الملف إلى منتجات. الصف الأول عناوين، وكل صف بعده منتج.
 * الأخطاء تمنع حفظ الصف؛ التنبيهات لا تمنعه (تصنيف غير معروف مثلاً).
 */
export function parseSupplierRows(
  rows: unknown[][],
  categories: Category[] = [],
): { rows: ParsedRow[]; missingColumns: string[] } {
  const nonEmpty = rows.filter((row) =>
    row.some((cell) => String(cell ?? "").trim() !== ""),
  );

  if (nonEmpty.length === 0) {
    return { rows: [], missingColumns: ["اسم المنتج", "سعرك"] };
  }

  const headerMap = mapHeaders(nonEmpty[0]);
  const missingColumns: string[] = [];
  if (headerMap.name === undefined) missingColumns.push("اسم المنتج");
  if (headerMap.supplierPrice === undefined) missingColumns.push("سعرك");

  if (missingColumns.length > 0) return { rows: [], missingColumns };

  const parsed: ParsedRow[] = [];

  nonEmpty.slice(1, MAX_IMPORT_ROWS + 1).forEach((row, index) => {
    const rowNumber = index + 2; // +1 للعناوين و +1 لأن Excel يبدأ من 1
    const errors: string[] = [];
    const warnings: string[] = [];

    const cell = (field: Field): unknown => {
      const column = headerMap[field];
      return column === undefined ? "" : row[column];
    };

    const name = toText(cell("name"), 200);
    if (!name) errors.push("اسم المنتج مفقود");

    const price = toNumber(cell("supplierPrice"));
    if (price === null) errors.push("السعر مفقود أو غير رقمي");
    else if (price <= 0) errors.push("السعر يجب أن يكون أكبر من صفر");

    const rawStock = cell("stock");
    let stock = toNumber(rawStock);
    if (stock === null && isUnlimitedWord(rawStock)) {
      stock = UNLIMITED_STOCK;
      warnings.push(`كمية غير محدودة — سجّلناها ${UNLIMITED_STOCK}`);
    } else if (stock === null) {
      stock = 0;
      const shown = toText(rawStock, 30);
      if (shown) warnings.push(`الكمية «${shown}» ليست رقماً — اعتبرناها صفر، فلن يُباع المنتج`);
      else if (headerMap.stock !== undefined) warnings.push("الكمية فارغة — اعتبرناها صفر، فلن يُباع المنتج");
    } else if (stock < 0) {
      errors.push("الكمية لا تقبل قيمة سالبة");
    }

    const { images, invalid } = parseImages(cell("images"));
    if (invalid > 0) {
      warnings.push(`${invalid} رابط صورة غير صالح — يجب أن يبدأ بـ http`);
    }

    let category = "";
    const rawCategory = cell("category");
    if (String(rawCategory ?? "").trim()) {
      const matched = matchCategory(rawCategory, categories);
      if (matched) category = matched;
      else warnings.push("التصنيف غير معروف — يحدده المتجر عند النشر");
    }

    if (errors.length > 0) {
      parsed.push({ rowNumber, errors, warnings });
      return;
    }

    parsed.push({
      rowNumber,
      errors,
      warnings,
      product: {
        name,
        nameEn: toText(cell("nameEn"), 200),
        description: toText(cell("description"), 4000),
        supplierPrice: price as number,
        stock: Math.floor(stock as number),
        sku: toText(cell("sku"), 60),
        category,
        images,
      },
    });
  });

  return { rows: parsed, missingColumns: [] };
}

/**
 * توحيد مخرجات قارئ Excel: بعض الإصدارات تُرجع صفوفاً مباشرة، وبعضها
 * `[{ sheet, data }]` لكل ورقة. نختار الورقة الأكثر صفوفاً — وهي ورقة
 * المنتجات عملياً، فلا يتعطّل الاستيراد لو كان في الملف أوراق جانبية.
 */
export function normalizeSheetData(input: unknown): unknown[][] {
  if (!Array.isArray(input) || input.length === 0) return [];
  if (Array.isArray(input[0])) return input as unknown[][];

  const sheets = (input as Array<{ data?: unknown }>)
    .map((sheet) => (Array.isArray(sheet?.data) ? (sheet.data as unknown[][]) : []))
    .filter((data) => data.length > 0);

  if (sheets.length === 0) return [];

  return sheets.reduce((best, current) =>
    current.length > best.length ? current : best,
  );
}

/**
 * محلّل CSV بسيط يراعي علامات الاقتباس والفواصل داخل النص والأسطر الجديدة،
 * ويتجاهل علامة BOM التي يضيفها Excel.
 */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];

    if (quoted) {
      if (char === '"') {
        if (clean[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        value += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === "," || char === ";" || char === "\t") {
      row.push(value);
      value = "";
    } else if (char === "\n") {
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else if (char !== "\r") {
      value += char;
    }
  }

  if (value !== "" || row.length > 0) {
    row.push(value);
    rows.push(row);
  }

  return rows;
}

/**
 * ملف قالب جاهز. نكتبه CSV بعلامة BOM ليفتح في Excel بعربية سليمة،
 * ويقدر المورد يحفظه xlsx ويعبّيه.
 */
export function buildTemplateCsv(): string {
  const example = [
    "شاحن سريع 65 واط",
    "65W Fast Charger",
    "شاحن جداري بمنفذين USB-C مع كيبل",
    "45",
    "30",
    "CHG-65W",
    "الإكسسوارات",
    "https://example.com/charger-1.jpg | https://example.com/charger-2.jpg",
  ];

  const escape = (cell: string) =>
    /[",;\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;

  return `\uFEFF${[TEMPLATE_HEADERS, example]
    .map((row) => row.map(escape).join(","))
    .join("\r\n")}\r\n`;
}
