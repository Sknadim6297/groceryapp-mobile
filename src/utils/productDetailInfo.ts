import { isProductInStock } from '@/data/resolveWishlistProducts';
import type { DemoProduct } from '@/types/catalog';
import { isValidBrandName, normalizeBrandKey } from '@/utils/brandIdentity';
import { computeUnitPrice } from '@/utils/unitPrice';

/** Same per-line ceiling the cart store enforces. */
export const MAX_CART_QUANTITY = 99;
const LOW_STOCK_AT = 5;

type SizeKind = 'mass' | 'volume' | 'count';

export type ProductPack = {
  /** Display label, e.g. "500 g" or "2 × 100 g". */
  label: string;
  /** "₹498 / kg" when the size is measurable. */
  unitPrice: string | null;
  kind: SizeKind | null;
  /** Total size in g, ml or pieces, used for ordering. */
  amount: number;
  /** Identity of this size within a variant family. */
  key: string;
  /** Product name with the size removed. */
  family: string;
};

type UnitDef = { kind: SizeKind; factor: number; label: string };

const UNITS: Record<string, UnitDef> = {
  kg: { kind: 'mass', factor: 1000, label: 'kg' },
  kgs: { kind: 'mass', factor: 1000, label: 'kg' },
  kilo: { kind: 'mass', factor: 1000, label: 'kg' },
  kilogram: { kind: 'mass', factor: 1000, label: 'kg' },
  kilograms: { kind: 'mass', factor: 1000, label: 'kg' },
  g: { kind: 'mass', factor: 1, label: 'g' },
  gm: { kind: 'mass', factor: 1, label: 'g' },
  gms: { kind: 'mass', factor: 1, label: 'g' },
  gram: { kind: 'mass', factor: 1, label: 'g' },
  grams: { kind: 'mass', factor: 1, label: 'g' },
  l: { kind: 'volume', factor: 1000, label: 'L' },
  lt: { kind: 'volume', factor: 1000, label: 'L' },
  ltr: { kind: 'volume', factor: 1000, label: 'L' },
  ltrs: { kind: 'volume', factor: 1000, label: 'L' },
  litre: { kind: 'volume', factor: 1000, label: 'L' },
  litres: { kind: 'volume', factor: 1000, label: 'L' },
  liter: { kind: 'volume', factor: 1000, label: 'L' },
  liters: { kind: 'volume', factor: 1000, label: 'L' },
  ml: { kind: 'volume', factor: 1, label: 'ml' },
  millilitre: { kind: 'volume', factor: 1, label: 'ml' },
  millilitres: { kind: 'volume', factor: 1, label: 'ml' },
  milliliter: { kind: 'volume', factor: 1, label: 'ml' },
  milliliters: { kind: 'volume', factor: 1, label: 'ml' },
  pc: { kind: 'count', factor: 1, label: 'pcs' },
  pcs: { kind: 'count', factor: 1, label: 'pcs' },
  piece: { kind: 'count', factor: 1, label: 'pcs' },
  pieces: { kind: 'count', factor: 1, label: 'pcs' },
  nos: { kind: 'count', factor: 1, label: 'pcs' },
  count: { kind: 'count', factor: 1, label: 'pcs' },
  unit: { kind: 'count', factor: 1, label: 'units' },
  units: { kind: 'count', factor: 1, label: 'units' },
  pants: { kind: 'count', factor: 1, label: 'pants' },
  diapers: { kind: 'count', factor: 1, label: 'diapers' },
  wipes: { kind: 'count', factor: 1, label: 'wipes' },
  pads: { kind: 'count', factor: 1, label: 'pads' },
  sachets: { kind: 'count', factor: 1, label: 'sachets' },
  sticks: { kind: 'count', factor: 1, label: 'sticks' },
  tablets: { kind: 'count', factor: 1, label: 'tablets' },
  capsules: { kind: 'count', factor: 1, label: 'capsules' },
  rolls: { kind: 'count', factor: 1, label: 'rolls' },
  bags: { kind: 'count', factor: 1, label: 'bags' },
  sheets: { kind: 'count', factor: 1, label: 'sheets' },
  pulls: { kind: 'count', factor: 1, label: 'pulls' },
};

const UNIT_PATTERN = Object.keys(UNITS)
  .sort((a, b) => b.length - a.length)
  .join('|');
const SIZE_PATTERN = `(?:(\\d+)\\s*[x×*]\\s*)?(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})\\b\\.?(?:\\s*[x×*]\\s*(\\d+)\\b)?`;
const PACK_OF = /\bpack\s+of\s+(\d+)\b/i;

type Measure = {
  kind: SizeKind;
  value: number;
  multiplier: number;
  def: UnitDef;
  amount: number;
};

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0900-\u0dff]+/g, ' ')
    .trim();
}

function findMeasures(text: string): { measures: Measure[]; rest: string } {
  const measures: Measure[] = [];
  const rest = text.replace(new RegExp(`(^|[^a-z0-9.])${SIZE_PATTERN}`, 'gi'), (whole, lead, pre, raw, unit, post) => {
    const def = UNITS[String(unit).toLowerCase()];
    const value = Number(raw);
    const multiplier = Number(pre ?? post ?? 1);
    if (!def || !(value > 0) || !(multiplier > 0)) {
      return whole;
    }
    measures.push({ kind: def.kind, value, multiplier, def, amount: value * def.factor * multiplier });
    return `${lead} `;
  });
  return { measures, rest };
}

function unitLabel(def: UnitDef, value: number): string {
  if (value === 1 && def.label === 'pcs') {
    return 'pc';
  }
  if (value === 1 && def.label === 'units') {
    return 'unit';
  }
  return def.label;
}

function fromMeasure(measure: Measure, price: number, family: string): ProductPack {
  const single = `${measure.value} ${unitLabel(measure.def, measure.value)}`;
  const base = measure.kind === 'mass' ? 'g' : measure.kind === 'volume' ? 'ml' : 'pcs';
  const perUnit = measure.kind === 'count' && measure.amount <= 1 ? null : computeUnitPrice(price, `${measure.amount} ${base}`);
  return {
    label: measure.multiplier > 1 ? `${measure.multiplier} × ${single}` : single,
    unitPrice: perUnit?.label ?? null,
    kind: measure.kind,
    amount: measure.amount,
    key: `${measure.kind}:${measure.multiplier}:${measure.amount}`,
    family,
  };
}

function fromCount(count: number, price: number, family: string): ProductPack {
  return {
    label: `Pack of ${count}`,
    unitPrice: count > 1 ? (computeUnitPrice(price, `${count} pcs`)?.label ?? null) : null,
    kind: 'count',
    amount: count,
    key: `pack:${count}`,
    family,
  };
}

/** Reads one unambiguous size out of free text. Combo packs with several sizes return null. */
function parsePack(text: string, price: number): ProductPack | null {
  const packOf = text.match(PACK_OF);
  const count = packOf ? Number(packOf[1]) : 1;
  const withoutPack = packOf ? text.replace(PACK_OF, ' ') : text;
  const { measures, rest } = findMeasures(withoutPack);
  const family = normalize(rest);
  const physical = measures.filter((measure) => measure.kind !== 'count');
  const candidates = physical.length > 0 ? physical : measures;
  const distinct = candidates.filter(
    (measure, index) =>
      candidates.findIndex((other) => other.kind === measure.kind && other.amount === measure.amount) === index,
  );
  if (distinct.length > 1) {
    return null;
  }
  const measure = distinct[0];
  if (!measure) {
    return packOf && count > 0 ? fromCount(count, price, family) : null;
  }
  // Keep any secondary count in the family so "10 pcs, 200 g" and "20 pcs, 200 g" stay apart.
  const extra = physical.length > 0 ? measures.filter((other) => other.kind === 'count').map((other) => other.amount) : [];
  const scoped = extra.length > 0 ? `${family} #${extra.join(',')}` : family;
  const pack =
    count > 1 && measure.multiplier === 1
      ? fromMeasure({ ...measure, multiplier: count, amount: measure.amount * count }, price, scoped)
      : fromMeasure(measure, price, scoped);
  // "500 ml (10 pcs)" is ambiguous about the total, so leave out the unit price.
  return extra.some((amount) => amount > 1) ? { ...pack, unitPrice: null } : pack;
}

/**
 * The catalogue mapper copies Brand into `unit` when the API sends no pack size,
 * so a live `unit` only counts when it reads as a real measurement.
 */
function explicitUnit(product: DemoProduct, live: boolean): string {
  const unit = product.unit?.trim() ?? '';
  if (!unit || !live) {
    return unit;
  }
  if (normalizeBrandKey(unit) === normalizeBrandKey(product.brand)) {
    return '';
  }
  return parsePack(unit, product.price) ? unit : '';
}

/** Pack size from the catalogue unit, or from a size stated in the product name. */
export function resolveProductPack(product: DemoProduct, live: boolean): ProductPack | null {
  const unit = explicitUnit(product, live);
  const named = parsePack(product.name, product.price);
  if (!unit) {
    return named;
  }
  const family = named?.family ?? normalize(product.name);
  const parsed = parsePack(unit, product.price);
  if (parsed) {
    return { ...parsed, label: parsed.family ? unit : parsed.label, family };
  }
  return { label: unit, unitPrice: null, kind: null, amount: 0, key: `text:${normalize(unit)}`, family };
}

export type ProductVariant = { product: DemoProduct; pack: ProductPack };

/**
 * Other pack sizes of the same item: catalogue products with the same brand, category
 * and name apart from the size. Empty when there is nothing to choose between.
 */
export function findProductVariants(
  product: DemoProduct,
  catalogue: readonly DemoProduct[],
  live: boolean,
): ProductVariant[] {
  const pack = resolveProductPack(product, live);
  if (!pack || pack.family.length < 3) {
    return [];
  }
  const brand = isValidBrandName(product.brand) ? normalizeBrandKey(product.brand) : '';
  const category = normalize(product.category ?? '');
  const bySize = new Map<string, ProductVariant>([[pack.key, { product, pack }]]);
  for (const other of catalogue) {
    if (other.id === product.id) {
      continue;
    }
    const otherBrand = isValidBrandName(other.brand) ? normalizeBrandKey(other.brand) : '';
    if (otherBrand !== brand || normalize(other.category ?? '') !== category) {
      continue;
    }
    const otherPack = resolveProductPack(other, live);
    if (!otherPack || otherPack.family !== pack.family || otherPack.kind !== pack.kind || bySize.has(otherPack.key)) {
      continue;
    }
    bySize.set(otherPack.key, { product: other, pack: otherPack });
  }
  if (bySize.size < 2) {
    return [];
  }
  return [...bySize.values()].sort((a, b) => a.pack.amount - b.pack.amount || a.product.price - b.product.price);
}

export type ProductStock = {
  inStock: boolean;
  /** Highest quantity this screen lets the shopper pick. */
  max: number;
  /** True when available stock, not the cart ceiling, sets the limit. */
  limitedByStock: boolean;
  tone: 'ok' | 'low' | 'out';
  label: string;
};

export function resolveProductStock(product: DemoProduct): ProductStock {
  const known = typeof product.stockQuantity === 'number' && Number.isFinite(product.stockQuantity);
  const stock = known ? Math.max(0, Math.floor(product.stockQuantity ?? 0)) : MAX_CART_QUANTITY;
  if (!isProductInStock(product) || stock < 1) {
    return { inStock: false, max: 0, limitedByStock: true, tone: 'out', label: 'Out of stock' };
  }
  const low = known && stock <= LOW_STOCK_AT;
  return {
    inStock: true,
    max: Math.min(MAX_CART_QUANTITY, stock),
    limitedByStock: known && stock <= MAX_CART_QUANTITY,
    tone: low ? 'low' : 'ok',
    label: low ? `Only ${stock} left` : 'In stock',
  };
}
