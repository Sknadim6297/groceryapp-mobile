import { homeLayout } from '@/constants/theme';

/** Narrowest card that still fits a clean 2-line title and price/action stack. */
export const PRODUCT_CARD_MIN = 136;
/** Home and Shop show two cards across when width allows. */
export const PRODUCT_ROW_COLUMNS = 2;

export function homeContentWidth(windowWidth: number): number {
  return Math.min(windowWidth, homeLayout.maxWidth);
}

/** Two cards across when each stays at least PRODUCT_CARD_MIN wide. */
export function productColumns(
  windowWidth: number,
  preferred: number,
  horizontalPadding: number,
  gap: number,
): number {
  const available = homeContentWidth(windowWidth) - horizontalPadding;
  const fit = Math.max(1, Math.floor((available + gap) / (PRODUCT_CARD_MIN + gap)));
  const wanted = Math.min(PRODUCT_ROW_COLUMNS, Math.max(1, preferred));
  return Math.min(wanted, fit);
}

export function productCardWidth(
  windowWidth: number,
  columns: number,
  horizontalPadding: number,
  gap: number,
): number {
  const available = homeContentWidth(windowWidth) - horizontalPadding;
  const safeColumns = Math.max(1, columns);
  return Math.floor((available - gap * (safeColumns - 1)) / safeColumns);
}

/** Horizontal shelf uses the same two-across width as the home grid. */
export function shelfCardWidth(windowWidth: number): number {
  const pad = homeLayout.gutter * 2;
  const gap = 10;
  const columns = productColumns(windowWidth, PRODUCT_ROW_COLUMNS, pad, gap);
  return productCardWidth(windowWidth, columns, pad, gap);
}
