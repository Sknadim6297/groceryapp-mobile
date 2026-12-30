import { useCallback, useMemo } from 'react';

import { useToast } from '@/components/ui/AppToast';
import { useMockCart } from '@/context/MockCartContext';
import type { DemoProduct } from '@/types/catalog';
import {
  notifyStockLimit,
  requestCartAddOne,
  requestCartQuantityChange,
} from '@/utils/cartQuantityPolicy';
import { resolveProductStock } from '@/utils/productDetailInfo';

/** Cart quantity controls shared by catalogue product cards. */
export function useCartProductQuantity(product: DemoProduct) {
  const { quantities, setQuantity } = useMockCart();
  const { showToast } = useToast();
  const stock = useMemo(() => resolveProductStock(product), [product]);
  const quantity = quantities[product.id] ?? 0;

  const changeQuantity = useCallback(
    (requested: number) => {
      requestCartQuantityChange({
        productId: product.id,
        stock,
        requested,
        setQuantity,
        showToast,
      });
    },
    [product.id, setQuantity, showToast, stock],
  );

  const addOne = useCallback(() => {
    requestCartAddOne({
      productId: product.id,
      stock,
      currentQuantity: quantity,
      setQuantity,
      showToast,
    });
  }, [product.id, quantity, setQuantity, showToast, stock]);

  const onLimit = useCallback(() => {
    notifyStockLimit(showToast, product.id, stock);
  }, [product.id, showToast, stock]);

  return {
    quantity,
    stock,
    max: stock.max,
    changeQuantity,
    addOne,
    onLimit,
  };
}