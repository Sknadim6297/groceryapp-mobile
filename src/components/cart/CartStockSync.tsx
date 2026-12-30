import { useEffect } from 'react';

import { useCatalogActions, useCatalogData } from '@/context/CatalogContext';
import { useMockCart } from '@/context/MockCartContext';
import { clampCartQuantity } from '@/utils/cartQuantityPolicy';
import { resolveProductStock } from '@/utils/productDetailInfo';

/** Clamps persisted cart quantities when catalogue stock is known. */
export function CartStockSync() {
  const { hydrated, quantities, setQuantity } = useMockCart();
  const { liveEnabled, findProduct, ensureCatalogLoaded } = useCatalogActions();
  const { hydrated: catalogHydrated, initialLoading, products } = useCatalogData();
  const catalogReady = !liveEnabled || (catalogHydrated && !initialLoading) || products.length > 0;
  const hasCartLines = Object.values(quantities).some((quantity) => quantity > 0);

  useEffect(() => {
    if (liveEnabled && hasCartLines) {
      ensureCatalogLoaded();
    }
  }, [ensureCatalogLoaded, hasCartLines, liveEnabled]);

  useEffect(() => {
    if (!hydrated || !catalogReady) {
      return;
    }
    for (const [productId, quantity] of Object.entries(quantities)) {
      if (quantity <= 0) {
        continue;
      }
      const product = findProduct(productId);
      if (!product) {
        continue;
      }
      const stock = resolveProductStock(product);
      const clamped = clampCartQuantity(quantity, stock.max);
      if (clamped !== quantity) {
        setQuantity(productId, clamped);
      }
    }
  }, [catalogReady, findProduct, hydrated, quantities, setQuantity]);

  return null;
}