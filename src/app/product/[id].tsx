// Lazy full-quality gallery: original Image1 and Image2–4 load only on product detail.
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { ShopEmptyState, type ShopEmptyAction } from '@/components/catalog/ShopCategoryNav';
import { ShopHeader } from '@/components/catalog/ShopHeader';
import { ProductSection } from '@/components/home/ProductSection';
import { ProductAccordion } from '@/components/product/ProductAccordion';
import { openBrandListing, ProductBrandCard } from '@/components/product/ProductBrandCard';
import { galleryHeight, ProductGallery } from '@/components/product/ProductGallery';
import { ProductHeaderActions } from '@/components/product/ProductHeaderActions';
import { ProductPurchaseBar } from '@/components/product/ProductPurchaseBar';
import { ProductReviewsPanel } from '@/components/product/ProductReviewsPanel';
import { ProductStarRating } from '@/components/product/ProductStarRating';
import { ProductTrustBadges } from '@/components/product/ProductTrustBadges';
import { ProductVariantPicker } from '@/components/product/ProductVariantPicker';
import { WriteReviewSheet } from '@/components/product/WriteReviewSheet';
import { AppIcon } from '@/components/ui/AppIcon';
import { useToast } from '@/components/ui/AppToast';
import { CatalogSoftErrorBanner } from '@/components/ui/CatalogSoftErrorBanner';
import { ProductDetailSkeleton } from '@/components/ui/LoadingSkeleton';
import { Reveal, RollingValue } from '@/components/ui/Motion';
import { BRAND_NAME } from '@/constants/brand';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCatalog, useEnsureCatalog } from '@/context/CatalogContext';
import { useCustomerProfile } from '@/context/CustomerProfileContext';
import { useProductReviews } from '@/context/ProductReviewsContext';
import { useRecentlyViewed } from '@/context/RecentlyViewedContext';
import { authoredProductDescription } from '@/data/productDetails';
import { navigateBackOrReplace } from '@/navigation/safeBack';
import type { DemoProduct } from '@/types/catalog';
import type { ReviewSortId } from '@/types/productReviews';
import { findCatalogueBrand, isValidBrandName, productMatchesBrand } from '@/utils/brandIdentity';
import { formatRupee } from '@/utils/cartBill';
import { contentColumnWidth } from '@/utils/contentWidth';
import { liveShelfIdForCategory, liveShelfIdForSubcategory, titleCaseCategory } from '@/utils/liveCatalogMeta';
import { CATALOGUE_NETWORK_ERROR_HINT } from '@/utils/networkConnectivity';
import {
  findProductVariants,
  resolveProductPack,
  resolveProductStock,
  type ProductStock,
  type ProductVariant,
} from '@/utils/productDetailInfo';
import { isDiscountedProduct } from '@/utils/productFilters';
import { buildProductShareMessage } from '@/utils/productShareMessage';

const RELATED_LIMIT = 8;
const NO_VARIANTS: ProductVariant[] = [];
const CLEARED_SCOPE = { category: undefined, parent: undefined, sub: undefined, brand: undefined };

type AccordionId = 'info' | 'review' | null;
type Fact = { label: string; value: string; onPress?: () => void };

function openShelf(category?: string | null) {
  router.push({ pathname: '/shop', params: { ...CLEARED_SCOPE, category: category ?? undefined } });
}

function shelfLabel(value: string | undefined): string | null {
  const trimmed = value?.trim().replace(/[,\s]+$/, '');
  return trimmed ? titleCaseCategory(trimmed) : null;
}

export default function ProductDetailScreen() {
  useEnsureCatalog();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const productId = Array.isArray(id) ? id[0] : id;
  const { width, height } = useWindowDimensions();
  const contentWidth = contentColumnWidth(width);
  const compact = contentWidth < 360;
  const gutter = compact ? 12 : homeLayout.gutter;
  const frameWidth = Math.round(contentWidth - gutter * 2);
  const frameHeight = galleryHeight(frameWidth, height);

  const {
    findProduct,
    initialLoading,
    loadingMore,
    liveEnabled,
    state,
    message,
    refresh,
    refreshing,
    loadProductGalleryImages,
    products: catalogueProducts,
  } = useCatalog();
  const product = productId ? findProduct(productId) : undefined;
  const resolvedId = product?.id;
  const [retrying, setRetrying] = useState(false);

  // Load once the product exists, and again after a refresh replaces the catalogue rows.
  useEffect(() => {
    if (!liveEnabled || !resolvedId || loadingMore || refreshing) {
      return;
    }
    void loadProductGalleryImages(resolvedId);
  }, [liveEnabled, loadProductGalleryImages, loadingMore, refreshing, resolvedId]);

  const variants = useMemo(
    () => (product ? findProductVariants(product, catalogueProducts, liveEnabled) : NO_VARIANTS),
    [catalogueProducts, liveEnabled, product],
  );
  // Switching pack size keeps the page in place; any other product starts fresh.
  const pageKey = variants[0]?.product.id ?? resolvedId ?? '';

  async function handleRetry() {
    if (retrying) {
      return;
    }
    setRetrying(true);
    try {
      await refresh();
    } finally {
      setRetrying(false);
    }
  }

  function shell(body: ReactNode) {
    return (
      <View style={styles.screen}>
        <View style={[styles.column, { width: contentWidth }]}>
          <ShopHeader title="Product details" eyebrow={BRAND_NAME} compact={compact} actions={<></>} idPrefix="product" />
          {body}
        </View>
      </View>
    );
  }

  // A deep-linked product may arrive with a later catalogue page.
  if (liveEnabled && (initialLoading || (!product && loadingMore))) {
    return shell(<ProductDetailSkeleton gutter={gutter} gallerySize={frameHeight} />);
  }

  const retryAction: ShopEmptyAction = {
    label: retrying || refreshing ? 'Retrying…' : 'Retry',
    accessibilityLabel: 'Retry',
    onPress: () => void handleRetry(),
    testID: 'product-retry',
  };

  if (!product) {
    const failed = liveEnabled && state.status === 'error';
    const actions: ShopEmptyAction[] = failed
      ? [retryAction, { label: 'Go back', onPress: () => navigateBackOrReplace('/home'), testID: 'product-go-back' }]
      : [{ label: 'Browse products', onPress: () => openShelf(), testID: 'product-browse' }];
    if (!failed && liveEnabled) {
      actions.push(retryAction);
    }
    return shell(
      <ScrollView contentContainerStyle={styles.stateWrap}>
        <ShopEmptyState
          icon={failed ? 'refresh' : 'box'}
          title={failed ? "Couldn't load this product" : 'Product unavailable'}
          body={
            failed
              ? message?.trim() || CATALOGUE_NETWORK_ERROR_HINT
              : 'This item may be sold out or no longer in the catalogue.'
          }
          actions={actions}
          testID={failed ? 'product-error' : 'product-unavailable'}
        />
      </ScrollView>,
    );
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.column, { width: contentWidth }]}>
        <ProductDetail
          key={pageKey}
          product={product}
          variants={variants}
          compact={compact}
          gutter={gutter}
          frameWidth={frameWidth}
          frameHeight={frameHeight}
          retrying={retrying || refreshing}
          onRetry={() => void handleRetry()}
        />
      </View>
    </View>
  );
}

function ProductDetail({
  product,
  variants,
  compact,
  gutter,
  frameWidth,
  frameHeight,
  retrying,
  onRetry,
}: {
  product: DemoProduct;
  variants: ProductVariant[];
  compact: boolean;
  gutter: number;
  frameWidth: number;
  frameHeight: number;
  retrying: boolean;
  onRetry: () => void;
}) {
  const { showToast } = useToast();
  const { recordView } = useRecentlyViewed();
  const { profile } = useCustomerProfile();
  const { session } = useAuthSession();
  const { findProduct, relatedProducts, liveEnabled, state, message, products: catalogueProducts } = useCatalog();
  const { summaryFor, sortedReviewsFor, voteFor, setVote, submitReview } = useProductReviews();

  const [openAccordion, setOpenAccordion] = useState<AccordionId>('info');
  const [sort, setSort] = useState<ReviewSortId>('newest');
  const [writeOpen, setWriteOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const scrollRef = useRef<{ scrollTo: (options: { y: number; animated?: boolean }) => void } | null>(null);
  const reviewsY = useRef(0);

  useEffect(() => {
    recordView(product.id);
  }, [product.id, recordView]);

  const pack = useMemo(() => resolveProductPack(product, liveEnabled), [liveEnabled, product]);
  const stock = resolveProductStock(product);
  const summary = summaryFor(product.id);
  const reviews = sortedReviewsFor(product.id, sort);

  /** Catalogue Brand only — never invent a brand for the explore card. */
  const { brand, brandCount } = useMemo(() => {
    if (!isValidBrandName(product.brand)) {
      return { brand: null, brandCount: 0 };
    }
    const name = product.brand!.trim();
    return {
      brand: findCatalogueBrand(catalogueProducts, name) ?? {
        id: `brand-${name.toLowerCase()}`,
        name,
        image: { uri: product.brandImageUrl ?? '' },
      },
      brandCount: catalogueProducts.filter((item) => productMatchesBrand(item, name)).length,
    };
  }, [catalogueProducts, product.brand, product.brandImageUrl]);

  const related = useMemo(() => {
    const siblings = new Set(variants.map((variant) => variant.product.id));
    const result = relatedProducts(product.id, liveEnabled ? Infinity : RELATED_LIMIT + siblings.size);
    const candidates = result.products.filter((item) => !siblings.has(item.id));
    // Items from the same subcategory lead the rail.
    const near = (item: DemoProduct) => (product.subcategory && item.subcategory === product.subcategory ? 0 : 1);
    const products = candidates.sort((a, b) => near(a) - near(b)).slice(0, RELATED_LIMIT);
    // The catalogue falls back to unrelated items when the category has nothing else.
    const sameShelf =
      Boolean(result.shelfId) &&
      (!liveEnabled || (Boolean(product.category) && products.every((item) => item.category === product.category)));
    return { ...result, products, sameShelf };
  }, [liveEnabled, product.category, product.id, product.subcategory, relatedProducts, variants]);

  const category = liveEnabled ? shelfLabel(product.category) : related.shelfName;
  const subcategory = liveEnabled ? shelfLabel(product.subcategory) : null;
  const categoryId = liveEnabled
    ? product.category
      ? liveShelfIdForCategory(product.category)
      : null
    : related.shelfId;
  const subcategoryId =
    liveEnabled && product.category && product.subcategory
      ? liveShelfIdForSubcategory(product.category, product.subcategory)
      : null;

  const description = liveEnabled ? null : authoredProductDescription(product.id);
  const discounted = isDiscountedProduct(product);
  const mrp = product.compareAt ?? 0;
  const savings = discounted ? Math.round(mrp) - Math.round(product.price) : 0;
  // Skip a unit price that only repeats the pack price.
  const unitPrice = pack?.unitPrice && !pack.unitPrice.startsWith(`${formatRupee(product.price)} `) ? pack.unitPrice : null;
  const authorName = profile?.name?.trim() || session?.name?.trim() || 'Guest';
  const cardPad = compact ? 12 : space.lg;

  const facts: Fact[] = [];
  if (brand) {
    facts.push({ label: 'Brand', value: brand.name, onPress: () => openBrandListing(brand.name) });
  }
  if (pack) {
    facts.push({ label: 'Pack size', value: pack.label });
    if (unitPrice) {
      facts.push({ label: 'Unit price', value: unitPrice });
    }
  }
  if (category) {
    facts.push({ label: 'Category', value: category, onPress: categoryId ? () => openShelf(categoryId) : undefined });
  }
  if (subcategory) {
    facts.push({
      label: 'Subcategory',
      value: subcategory,
      onPress: subcategoryId ? () => openShelf(subcategoryId) : undefined,
    });
  }
  if (discounted) {
    facts.push({ label: 'MRP', value: formatRupee(mrp) });
  }
  facts.push({ label: 'Availability', value: stock.inStock ? 'In stock' : 'Out of stock' });
  if (UI_PREVIEW_MODE) {
    facts.push({ label: 'Return window', value: '72 hours (store policy)' });
  }
  facts.push({ label: 'Support', value: 'Help Center & Chat', onPress: () => router.push('/help') });

  async function shareProduct() {
    const id = product.id.trim();
    if (!id || !findProduct(id)) {
      showToast('error', 'This product is unavailable and cannot be shared.');
      return;
    }
    const text = buildProductShareMessage({ productId: id, productName: product.name });
    try {
      await Share.share({ message: text });
    } catch (error) {
      if (Platform.OS !== 'web') {
        showToast('error', 'Could not open the share sheet.');
        return;
      }
      // Closing the browser share sheet is not a failure.
      if ((error as { name?: string } | null)?.name === 'AbortError') {
        return;
      }
      try {
        const copied = await Clipboard.setStringAsync(text);
        if (copied === false) {
          throw new Error('copy failed');
        }
        showToast('success', 'Product link copied');
      } catch {
        showToast('error', 'Could not open the share sheet.');
      }
    }
  }

  function toggleAccordion(next: AccordionId) {
    setOpenAccordion((current) => (current === next ? null : next));
  }

  return (
    <>
      <ShopHeader
        title={scrolled ? product.name : compact ? 'Details' : 'Product details'}
        eyebrow={BRAND_NAME}
        compact={compact}
        idPrefix="product"
        actions={<ProductHeaderActions productId={product.id} productName={product.name} onShare={() => void shareProduct()} />}
      />

      <ScrollView
        ref={(node) => {
          scrollRef.current = node;
        }}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={64}
        onScroll={(event) => {
          const next = event.nativeEvent.contentOffset.y > frameHeight + 60;
          if (next !== scrolled) {
            setScrolled(next);
          }
        }}
        testID="product-scroll">
        {liveEnabled && state.status === 'error' ? (
          <CatalogSoftErrorBanner message={message} onRetry={onRetry} retrying={retrying} />
        ) : null}

        <View style={[styles.stack, { paddingHorizontal: gutter }]}>
          <ProductGallery key={product.id} product={product} width={frameWidth} height={frameHeight} dimmed={!stock.inStock} />

          <Reveal index={1} style={[styles.card, { padding: cardPad }]}>
            <View style={styles.identity}>
              <View style={styles.topRow}>
                {brand ? (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`Shop all ${brand.name} products`}
                    hitSlop={8}
                    onPress={() => openBrandListing(brand.name)}
                    style={styles.brandLink}
                    testID="product-brand">
                    <Text numberOfLines={1} style={styles.brand}>
                      {brand.name}
                    </Text>
                    <AppIcon name="chevron" color={colors.primaryInk} size={14} strokeWidth={2.4} />
                  </Pressable>
                ) : category ? (
                  <Text numberOfLines={1} style={[styles.brand, styles.shrink]}>
                    {category}
                  </Text>
                ) : (
                  <View />
                )}
                <StockPill stock={stock} />
              </View>

              <Text accessibilityRole="header" style={[styles.name, compact && styles.nameCompact]} testID="product-name">
                {product.name}
              </Text>

              {pack || summary.total > 0 ? (
                <View style={styles.metaRow}>
                  {pack ? (
                    <View style={styles.packChip}>
                      <AppIcon name="box" color={colors.textSecondary} size={13} />
                      <Text style={styles.packLabel} testID="product-pack">
                        {pack.label}
                      </Text>
                    </View>
                  ) : null}
                  {summary.total > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Rated ${summary.average.toFixed(1)} from ${summary.total} ${summary.total === 1 ? 'review' : 'reviews'}`}
                      hitSlop={8}
                      onPress={() => {
                        setOpenAccordion('review');
                        requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: reviewsY.current, animated: true }));
                      }}
                      style={styles.rating}>
                      <ProductStarRating rating={summary.average} size={13} showValue />
                      <Text style={styles.reviewCount}>({summary.total})</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>

            <View style={styles.divider} />

            <View style={styles.priceBlock}>
              <View style={styles.priceRow}>
                <View testID="product-price" accessible accessibilityLabel={`Price ${formatRupee(product.price)}`}>
                  <RollingValue value={product.price} label={formatRupee(product.price)} lineHeight={34} style={styles.price} />
                </View>
                {discounted ? (
                  <Text style={styles.mrpLabel} accessibilityLabel={`MRP ${formatRupee(mrp)}`} testID="product-mrp">
                    MRP <Text style={styles.mrp}>{formatRupee(mrp)}</Text>
                  </Text>
                ) : null}
                {discounted && product.discountLabel ? (
                  <View style={styles.deal}>
                    <Text style={styles.dealLabel} testID="product-discount">
                      {product.discountLabel}
                    </Text>
                  </View>
                ) : null}
              </View>
              {savings > 0 || unitPrice ? (
                <View style={styles.metaRow}>
                  {savings > 0 ? (
                    <View style={styles.saveRow}>
                      <AppIcon name="tag" color={colors.success} size={13} strokeWidth={2.2} />
                      <Text style={styles.save}>You save {formatRupee(savings)}</Text>
                    </View>
                  ) : null}
                  {unitPrice ? <Text style={styles.unitPrice}>{unitPrice}</Text> : null}
                </View>
              ) : null}
            </View>

            {variants.length > 1 ? (
              <ProductVariantPicker
                variants={variants}
                selectedId={product.id}
                width={frameWidth - cardPad * 2 - 2}
                onSelect={(next) => router.setParams({ id: next })}
              />
            ) : null}

            <ProductTrustBadges />
          </Reveal>

          <Reveal index={2}>
            <ProductAccordion
              title="Product details"
              icon="info"
              open={openAccordion === 'info'}
              onToggle={() => toggleAccordion('info')}
              testID="product-info-toggle">
              {description ? <Text style={styles.body}>{description}</Text> : null}
              <View style={styles.facts} testID="product-facts">
                {facts.map((fact, index) => (
                  <FactRow key={fact.label} fact={fact} first={index === 0} />
                ))}
              </View>
              <Text style={styles.note}>
                {liveEnabled
                  ? 'Check the pack for storage advice. Prices may change when stock updates.'
                  : 'Prices shown are for this preview catalogue and may differ from a live store quote.'}
              </Text>
            </ProductAccordion>
          </Reveal>

          {brand ? (
            <Reveal index={3}>
              <ProductBrandCard brand={brand} count={brandCount} />
            </Reveal>
          ) : null}

          <View
            onLayout={(event) => {
              reviewsY.current = event.nativeEvent.layout.y;
            }}>
            <ProductAccordion
              title="Reviews"
              subtitle={
                summary.total > 0
                  ? `${summary.average.toFixed(1)} average rating`
                  : openAccordion === 'review'
                    ? undefined
                    : 'No reviews yet'
              }
              icon="star"
              badge={summary.total > 0 ? String(summary.total) : undefined}
              open={openAccordion === 'review'}
              onToggle={() => toggleAccordion('review')}
              testID="product-reviews-toggle">
              <ProductReviewsPanel
                summary={summary}
                reviews={reviews}
                sort={sort}
                onSortChange={setSort}
                voteFor={voteFor}
                onVote={setVote}
                onWriteReview={() => setWriteOpen(true)}
                compact
              />
            </ProductAccordion>
          </View>
        </View>

        {related.products.length > 0 ? (
          <View testID="product-related">
            <ProductSection
              title={related.sameShelf ? 'Similar products' : 'You may also like'}
              subtitle={related.sameShelf && category ? `More from ${category}` : undefined}
              icon="basket"
              products={related.products}
              columns={4}
              onViewAll={() => openShelf(related.sameShelf ? related.shelfId : null)}
            />
          </View>
        ) : null}
      </ScrollView>

      <ProductPurchaseBar product={product} stock={stock} packLabel={pack?.label ?? null} gutter={gutter} />

      <WriteReviewSheet
        visible={writeOpen}
        productName={product.name}
        authorName={authorName}
        onClose={() => setWriteOpen(false)}
        onSubmit={(draft) => {
          const result = submitReview({
            productId: product.id,
            rating: draft.rating,
            body: draft.body,
            tags: draft.tags,
            photoUris: draft.photoUris,
            authorName,
          });
          if (!result.ok) {
            return result;
          }
          setOpenAccordion('review');
          setSort('newest');
          return { ok: true };
        }}
      />
    </>
  );
}

function StockPill({ stock }: { stock: ProductStock }) {
  const tone = stock.tone === 'ok' ? colors.success : stock.tone === 'low' ? colors.warning : colors.danger;
  return (
    <View
      style={[styles.stock, stock.tone === 'ok' ? styles.stockOk : stock.tone === 'low' ? styles.stockLow : styles.stockOut]}
      testID="product-stock">
      <View style={[styles.stockDot, { backgroundColor: tone }]} />
      <Text maxFontSizeMultiplier={1.2} style={styles.stockLabel}>
        {stock.label}
      </Text>
    </View>
  );
}

function FactRow({ fact, first }: { fact: Fact; first: boolean }) {
  const content = (
    <>
      <Text style={styles.factLabel}>{fact.label}</Text>
      <View style={styles.factValueRow}>
        <Text style={[styles.factValue, fact.onPress && styles.factLink]}>{fact.value}</Text>
        {fact.onPress ? <AppIcon name="chevron" color={colors.primaryInk} size={14} /> : null}
      </View>
    </>
  );
  if (fact.onPress) {
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${fact.label}: ${fact.value}`}
        onPress={fact.onPress}
        style={({ pressed }) => [styles.fact, !first && styles.factDivided, pressed && styles.pressed]}>
        {content}
      </Pressable>
    );
  }
  return <View style={[styles.fact, !first && styles.factDivided]}>{content}</View>;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.warmBackground,
  },
  column: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  stateWrap: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingBottom: space.xl,
  },
  stack: {
    paddingTop: space.lg,
    gap: 14,
  },
  card: {
    gap: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  identity: {
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brandLink: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  shrink: {
    flexShrink: 1,
  },
  brand: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  stock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  stockOk: {
    backgroundColor: colors.successSoft,
  },
  stockLow: {
    backgroundColor: colors.softYellow,
  },
  stockOut: {
    backgroundColor: colors.dangerSoft,
  },
  stockDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  stockLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  name: {
    fontFamily: fonts.extrabold,
    fontSize: 21,
    lineHeight: 27,
    letterSpacing: -0.4,
    color: colors.text,
  },
  nameCompact: {
    fontSize: 19,
    lineHeight: 25,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
    rowGap: 6,
  },
  packChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.xs,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  packLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  rating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  reviewCount: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
  },
  priceBlock: {
    gap: 6,
  },
  priceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 4,
  },
  price: {
    fontFamily: fonts.extrabold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.6,
    color: colors.text,
  },
  mrpLabel: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  mrp: {
    textDecorationLine: 'line-through',
  },
  deal: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.xs,
    backgroundColor: colors.softYellow,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  dealLabel: {
    fontFamily: fonts.extrabold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  saveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  save: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.success,
  },
  unitPrice: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
  },
  facts: {
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fact: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  factDivided: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  factLabel: {
    width: 92,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  factValueRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
  },
  factValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  factLink: {
    color: colors.primaryInk,
  },
  note: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.7,
  },
});
