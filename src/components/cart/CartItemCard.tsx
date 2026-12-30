import { router } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { cartStyles } from '@/components/cart/cartStyles';
import { CartStepper } from '@/components/home/CartStepper';
import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PressScale, RollingValue } from '@/components/ui/Motion';
import { colors, fonts, radii } from '@/constants/theme';
import { isProductInStock } from '@/data/resolveWishlistProducts';
import { isValidBrandName } from '@/utils/brandIdentity';
import { formatAmount, type CartReviewLine } from '@/utils/cartReview';
import type { ProductPack } from '@/utils/productDetailInfo';
import { isDiscountedProduct } from '@/utils/productFilters';

type CartItemCardProps = {
  line: CartReviewLine;
  pack: ProductPack | null;
  /** True when the catalogue sells this item in other pack sizes. */
  isVariant: boolean;
  compact: boolean;
  saved: boolean;
  onChange: (quantity: number) => void;
  onLimit: () => void;
  onRemove: () => void;
  onMoveToWishlist?: () => void;
};

export function CartItemCard({
  line,
  pack,
  isVariant,
  compact,
  saved,
  onChange,
  onLimit,
  onRemove,
  onMoveToWishlist,
}: CartItemCardProps) {
  const { id, product, quantity, stock, overLimit } = line;
  const available = isProductInStock(product);
  const discounted = isDiscountedProduct(product);
  const mrp = product.compareAt ?? product.price;
  const lineTotal = product.price * quantity;
  const lineMrp = mrp * quantity;
  const brand = isValidBrandName(product.brand) ? product.brand!.trim() : null;
  const unitPrice =
    pack?.unitPrice && !pack.unitPrice.startsWith(`${formatAmount(product.price)} `) ? pack.unitPrice : null;
  const packLabel = pack ? (isVariant ? `Size: ${pack.label}` : pack.label) : null;
  const meta = [brand, unitPrice].filter(Boolean).join(' · ');
  const thumb = compact ? 60 : 72;
  const open = () => router.push({ pathname: '/product/[id]', params: { id: product.id } });

  const priceLabel = [
    `${formatAmount(lineTotal)} for ${quantity}`,
    discounted ? `MRP ${formatAmount(lineMrp)}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View
      style={[cartStyles.card, styles.card, { padding: compact ? 10 : 12 }, overLimit && styles.cardAlert]}
      testID={`cart-item-${id}`}>
      <View style={[styles.top, compact && styles.topCompact]}>
        <Pressable
          accessibilityRole="button"
          tabIndex={Platform.OS === 'web' ? -1 : undefined}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          aria-hidden
          onPress={open}
          style={[styles.thumb, { width: thumb, height: thumb }, !available && styles.dim]}>
          <CatalogImage source={product.image} style={styles.image} framed inset={5} identityKey={product.id} />
        </Pressable>

        <View style={styles.body}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={[`Open ${product.name}`, packLabel, meta].filter(Boolean).join(', ')}
            onPress={open}
            style={({ pressed }) => [styles.copy, pressed && cartStyles.pressed]}
            testID={`cart-open-${id}`}>
            <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={styles.name}>
              {product.name}
            </Text>
            {packLabel || meta ? (
              <View style={styles.metaRow}>
                {packLabel ? (
                  <View style={[styles.pack, isVariant && styles.variant]}>
                    <Text numberOfLines={1} style={[styles.packLabel, isVariant && styles.variantLabel]} testID={`cart-pack-${id}`}>
                      {packLabel}
                    </Text>
                  </View>
                ) : null}
                {meta ? (
                  <Text numberOfLines={1} style={[cartStyles.meta, styles.shrink]}>
                    {meta}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </Pressable>

          {available ? (
            <>
              {quantity > 1 || (discounted && product.discountLabel) || (stock.tone === 'low' && !overLimit) ? (
                <View style={styles.metaRow}>
                  {quantity > 1 ? (
                    <Text style={cartStyles.meta} testID={`cart-each-${id}`}>
                      {formatAmount(product.price)} each
                    </Text>
                  ) : null}
                  {discounted && product.discountLabel ? (
                    <View style={styles.deal}>
                      <Text maxFontSizeMultiplier={1.2} style={styles.dealLabel}>
                        {product.discountLabel}
                      </Text>
                    </View>
                  ) : null}
                  {stock.tone === 'low' && !overLimit ? (
                    <Text style={styles.lowStock} testID={`cart-stock-${id}`}>
                      {stock.label}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              <View style={styles.buyRow}>
                <View style={styles.prices} accessible accessibilityLabel={priceLabel} testID={`cart-price-${id}`}>
                  <RollingValue value={lineTotal} label={formatAmount(lineTotal)} lineHeight={21} style={styles.price} />
                  {discounted ? (
                    <Text style={styles.mrp} testID={`cart-mrp-${id}`}>
                      {formatAmount(lineMrp)}
                    </Text>
                  ) : null}
                </View>
                <View style={[styles.stepper, compact && styles.stepperCompact]} testID={`cart-stepper-${id}`}>
                  <CartStepper
                    productId={id}
                    productName={product.name}
                    quantity={quantity}
                    inStock
                    max={stock.max}
                    onAdd={() => onChange(1)}
                    onChange={(next) => {
                      if (next < quantity || next <= stock.max) {
                        onChange(next);
                      }
                    }}
                    onLimit={onLimit}
                  />
                </View>
              </View>
            </>
          ) : (
            <View style={styles.metaRow}>
              <View style={styles.outPill}>
                <Text style={styles.outLabel}>Out of stock</Text>
              </View>
              <Text style={cartStyles.meta}>Not included in your total</Text>
            </View>
          )}
        </View>
      </View>

      {overLimit ? (
        <View style={styles.alert} accessibilityRole="alert" testID={`cart-limit-${id}`}>
          <AppIcon name="info" color={colors.danger} size={16} />
          <Text style={styles.alertText}>
            {stock.max > 0 ? `Only ${stock.max} available. Reduce the quantity to continue.` : 'No stock left. Remove this item to continue.'}
          </Text>
          {stock.max > 0 ? (
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={`Set ${product.name} quantity to ${stock.max}`}
              hitSlop={6}
              onPress={() => onChange(stock.max)}
              style={styles.alertAction}
              testID={`cart-fix-${id}`}>
              <Text style={styles.alertActionLabel}>Set to {stock.max}</Text>
            </PressScale>
          ) : null}
        </View>
      ) : null}

      <View style={styles.actions}>
        {onMoveToWishlist ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Move ${product.name} to wishlist`}
            hitSlop={4}
            onPress={onMoveToWishlist}
            style={({ pressed }) => [styles.action, styles.shrink, pressed && cartStyles.pressed]}
            testID={`cart-wish-${id}`}>
            <AppIcon name={saved ? 'heartFill' : 'heart'} color={saved ? colors.danger : colors.textSecondary} size={15} />
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.actionLabel}>
              Move to wishlist
            </Text>
          </Pressable>
        ) : (
          <View />
        )}
        <RemoveAction label={`Remove ${product.name} from cart`} onPress={onRemove} testID={`cart-remove-${id}`} />
      </View>
    </View>
  );
}

function RemoveAction({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && cartStyles.pressed]}
      testID={testID}>
      <AppIcon name="trash" color={colors.danger} size={15} />
      <Text maxFontSizeMultiplier={1.2} style={[styles.actionLabel, styles.removeLabel]}>
        Remove
      </Text>
    </Pressable>
  );
}

/** Cart line whose product is not in the catalogue. */
export function MissingCartItem({
  id,
  quantity,
  compact,
  unconfirmed,
  onRemove,
}: {
  id: string;
  quantity: number;
  compact: boolean;
  /** The catalogue failed to load fully, so the item may still exist. */
  unconfirmed: boolean;
  onRemove: () => void;
}) {
  return (
    <View style={[cartStyles.card, styles.card, { padding: compact ? 10 : 12 }]} testID={`cart-missing-${id}`}>
      <View style={[styles.top, styles.center]}>
        <View style={[styles.thumb, styles.missingThumb]}>
          <AppIcon name="box" color={colors.textSecondary} size={22} />
        </View>
        <View style={styles.body}>
          <Text style={styles.name}>{unconfirmed ? "Couldn't load this item" : 'Item unavailable'}</Text>
          <Text style={cartStyles.meta}>
            {unconfirmed
              ? `Quantity ${quantity}. Retry loading the catalogue.`
              : `Quantity ${quantity}. It may be sold out or removed from the store.`}
          </Text>
        </View>
      </View>
      <View style={[styles.actions, styles.actionsEnd]}>
        <RemoveAction label="Remove unavailable item from cart" onPress={onRemove} testID={`cart-remove-${id}`} />
      </View>
    </View>
  );
}

export function CartItemSkeleton({ compact }: { compact: boolean }) {
  const thumb = compact ? 60 : 72;
  return (
    <View style={[cartStyles.card, styles.card, { padding: compact ? 10 : 12 }]}>
      <View style={[styles.top, compact && styles.topCompact]}>
        <LoadingSkeleton width={thumb} height={thumb} />
        <View style={[styles.body, styles.skeletonBody]}>
          <LoadingSkeleton height={14} width="85%" borderRadius={6} />
          <LoadingSkeleton height={12} width="50%" borderRadius={6} />
          <LoadingSkeleton height={12} width="35%" borderRadius={6} />
        </View>
      </View>
      <View style={styles.buyRow}>
        <LoadingSkeleton height={20} width={90} borderRadius={6} />
        <LoadingSkeleton height={36} width={104} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8,
  },
  cardAlert: {
    borderColor: '#FCA5A5',
  },
  top: {
    flexDirection: 'row',
    gap: 12,
  },
  topCompact: {
    gap: 10,
  },
  center: {
    alignItems: 'center',
  },
  thumb: {
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  dim: {
    opacity: 0.5,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  missingThumb: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  skeletonBody: {
    gap: 10,
    paddingTop: 4,
  },
  copy: {
    gap: 4,
  },
  name: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
    rowGap: 4,
  },
  shrink: {
    flexShrink: 1,
  },
  pack: {
    maxWidth: '100%',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surfaceMuted,
  },
  variant: {
    borderColor: colors.borderWarm,
    backgroundColor: colors.cream,
  },
  packLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  variantLabel: {
    color: colors.primaryInk,
  },
  deal: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: colors.softYellow,
  },
  dealLabel: {
    fontFamily: fonts.extrabold,
    fontSize: 11,
    lineHeight: 15,
    color: colors.primaryInk,
  },
  lowStock: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  outPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.dangerSoft,
  },
  outLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.danger,
  },
  buyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 'auto',
    paddingTop: 2,
  },
  prices: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
  },
  price: {
    fontFamily: fonts.extrabold,
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: -0.3,
    color: colors.text,
  },
  mrp: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
    textDecorationLine: 'line-through',
  },
  stepper: {
    width: 100,
    height: 36,
  },
  stepperCompact: {
    width: 94,
  },
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: radii.sm,
    backgroundColor: colors.dangerSoft,
  },
  alertText: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text,
  },
  alertAction: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: radii.xs,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: colors.white,
    justifyContent: 'center',
  },
  alertActionLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.danger,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 2,
    marginBottom: -6,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  actionsEnd: {
    justifyContent: 'flex-end',
  },
  action: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionLabel: {
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  removeLabel: {
    color: colors.danger,
  },
});
