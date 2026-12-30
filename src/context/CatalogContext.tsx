import type { ImageSource } from "expo-image";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  LIVE_CATALOGUE_CONNECTED,
  PRODUCTS_COMPANY,
} from "@/constants/liveData";
import { findDemoProduct } from "@/data/findDemoProduct";
import { listCatalogProducts } from "@/data/listCatalogProducts";
import {
  listShopShelves,
  relatedCatalogProducts,
  type ShopShelf,
} from "@/data/shopCatalog";
import {
  fetchCategories,
  fetchProductImages,
  fetchSubcategories,
  readCategoriesMemorySnapshot,
  type LiveCategoryRecord,
  type LiveSubcategoryRecord,
} from "@/services/catalogMetaApi";
import {
  fetchProducts,
  readCatalogMemorySnapshot,
} from "@/services/productsApi";
import type { DemoProduct } from "@/types/catalog";
import {
  liveShelfIdForCategory,
  liveShelfIdForSubcategory,
  titleCaseCategory,
} from "@/utils/liveCatalogMeta";
import { recyclingKeyForImageUri } from "@/utils/productImageSource";

type CatalogState =
  | { status: "idle" }
  | { status: "local" }
  | { status: "loading" }
  | { status: "ready"; products: DemoProduct[] }
  | { status: "refreshing"; products: DemoProduct[] }
  | { status: "error"; message: string; products: DemoProduct[] };

type CatalogContextValue = {
  /** True when EXPO_PUBLIC_PRODUCTS_COMPANY is set. */
  liveEnabled: boolean;
  hydrated: boolean;
  /** First live fetch in progress (no products yet). */
  initialLoading: boolean;
  /** Pull/background refresh while previous products stay visible. */
  refreshing: boolean;
  /** Later catalogue pages are still arriving after the first page painted. */
  loadingMore: boolean;
  state: CatalogState;
  /**
   * Live products when the API succeeded (or last good cache during refresh/error).
   * Empty only on first load / hard empty — never silently swapped for mocks in live mode.
   * Demo fixtures only when live catalogue is not configured.
   */
  products: DemoProduct[];
  /** Categories from GET /api/values/categories (names; images only when small enough). */
  remoteCategories: LiveCategoryRecord[];
  message: string | null;
  /** Idempotent — shopping screens call this instead of mount-time catalogue load. */
  ensureCatalogLoaded: () => void;
  refresh: () => Promise<DemoProduct[] | null>;
  findProduct: (id: string) => DemoProduct | undefined;
  listShelves: (requestedId?: string) => ShopShelf[];
  relatedProducts: (
    productId: string,
    limit?: number,
  ) => {
    shelfId: string | null;
    shelfName: string | null;
    products: DemoProduct[];
  };
  /** Lazy GET productimages — merges Image2–4 into catalogue product.images. */
  loadProductGalleryImages: (productId: string) => Promise<ImageSource[]>;
  /** Lazy GET subcategories?category= — for category drill-down. */
  loadSubcategories: (categoryName: string) => Promise<LiveSubcategoryRecord[]>;
};

const CatalogContext = createContext<CatalogContextValue | null>(null);

type CatalogDataContextValue = Pick<
  CatalogContextValue,
  | "hydrated"
  | "initialLoading"
  | "refreshing"
  | "loadingMore"
  | "state"
  | "products"
  | "remoteCategories"
  | "message"
>;

type CatalogActionsContextValue = Pick<
  CatalogContextValue,
  | "liveEnabled"
  | "ensureCatalogLoaded"
  | "refresh"
  | "findProduct"
  | "listShelves"
  | "relatedProducts"
  | "loadProductGalleryImages"
  | "loadSubcategories"
>;

const CatalogDataContext = createContext<CatalogDataContextValue | null>(null);
const CatalogActionsContext = createContext<CatalogActionsContextValue | null>(
  null,
);

const LIVE_SHELF_ID = "live-catalogue";

function productsFromState(state: CatalogState): DemoProduct[] {
  if (state.status === "ready" || state.status === "refreshing") {
    return state.products;
  }
  if (state.status === "error") {
    return state.products;
  }
  return [];
}

function imageKey(source: ImageSource): string | null {
  if (
    typeof source !== "object" ||
    source == null ||
    !("uri" in source) ||
    typeof source.uri !== "string"
  ) {
    return null;
  }
  if (source.uri.trim().length === 0) {
    return null;
  }
  return typeof source.cacheKey === "string" && source.cacheKey.length > 0
    ? source.cacheKey
    : recyclingKeyForImageUri(source.uri);
}

function mergeGalleryImages(
  primary: ImageSource,
  extras: ImageSource[],
): ImageSource[] {
  const out: ImageSource[] = [];
  const seen = new Set<string>();
  for (const source of [primary, ...extras]) {
    const key = imageKey(source);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(source);
  }
  return out.length > 0 ? out : [primary];
}

function buildLiveShelves(
  products: DemoProduct[],
  requestedId?: string,
): ShopShelf[] {
  // Prefer SubCategory shelves when present; otherwise one shelf per Category.
  const byShelf = new Map<string, { name: string; products: DemoProduct[] }>();
  for (const product of products) {
    const category = product.category?.trim();
    const subcategory = product.subcategory?.trim();
    let id: string;
    let name: string;
    if (category && subcategory) {
      id = liveShelfIdForSubcategory(category, subcategory);
      name = titleCaseCategory(subcategory);
    } else if (category) {
      id = liveShelfIdForCategory(category);
      name = titleCaseCategory(category);
    } else {
      id = LIVE_SHELF_ID;
      name = "All products";
    }
    const list = byShelf.get(id);
    if (list) {
      list.products.push(product);
    } else {
      byShelf.set(id, { name, products: [product] });
    }
  }

  // Also keep parent-category shelves so /shop?category=live-parent still works
  // when the user opens a parent that has real subcategories.
  for (const product of products) {
    const category = product.category?.trim();
    if (!category || !product.subcategory?.trim()) {
      continue;
    }
    const parentId = liveShelfIdForCategory(category);
    const list = byShelf.get(parentId);
    if (list) {
      if (!list.products.some((row) => row.id === product.id)) {
        list.products.push(product);
      }
    } else {
      byShelf.set(parentId, {
        name: titleCaseCategory(category),
        products: [product],
      });
    }
  }

  const shelves: ShopShelf[] = [];
  for (const [id, shelf] of byShelf) {
    shelves.push({
      id,
      name: shelf.name,
      image: shelf.products[0]?.image ?? { uri: "" },
      products: shelf.products,
    });
  }
  shelves.sort((a, b) => a.name.localeCompare(b.name));

  if (requestedId) {
    const match = shelves.find((shelf) => shelf.id === requestedId);
    if (match) {
      return [match, ...shelves.filter((shelf) => shelf.id !== requestedId)];
    }
  }
  return shelves;
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const liveEnabled = LIVE_CATALOGUE_CONNECTED;
  const [state, setState] = useState<CatalogState>(
    liveEnabled ? { status: "idle" } : { status: "local" },
  );
  const [hydrated, setHydrated] = useState(!liveEnabled);
  const [loadingMore, setLoadingMore] = useState(false);
  const [remoteCategories, setRemoteCategories] = useState<
    LiveCategoryRecord[]
  >([]);
  const requestId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const catalogActivated = useRef(false);
  const hydratedRef = useRef(hydrated);
  const stateRef = useRef(state);
  hydratedRef.current = hydrated;
  stateRef.current = state;
  const productsRef = useRef<DemoProduct[]>([]);
  const galleryInFlight = useRef(new Map<string, Promise<ImageSource[]>>());
  const subcategoryCache = useRef(new Map<string, LiveSubcategoryRecord[]>());
  const subcategoryInFlight = useRef(new Map<string, Promise<LiveSubcategoryRecord[]>>());

  const applyProductPage = useCallback(
    (
      requestToken: number,
      controller: AbortController,
      products: DemoProduct[],
      meta: { page: number; hasMore: boolean },
    ) => {
      if (requestToken !== requestId.current || controller.signal.aborted) {
        return;
      }
      productsRef.current = products;
      setLoadingMore(meta.hasMore);
      setState((prev) => {
        if (meta.page === 1) {
          return { status: "ready", products };
        }
        if (prev.status === "ready" || prev.status === "refreshing") {
          return { ...prev, status: "ready", products };
        }
        return { status: "ready", products };
      });
      if (meta.page === 1) {
        setHydrated(true);
      }
    },
    [],
  );

  const continueCatalogPages = useCallback(
    async (requestToken: number, controller: AbortController) => {
      const result = await fetchProducts(PRODUCTS_COMPANY, {
        signal: controller.signal,
        startPage: 2,
        seedProducts: productsRef.current,
        onPage: (products, meta) =>
          applyProductPage(requestToken, controller, products, meta),
      });

      if (requestToken !== requestId.current || controller.signal.aborted) {
        return;
      }

      setLoadingMore(false);
      if (result.ok) {
        productsRef.current = result.products;
        setState({ status: "ready", products: result.products });
        setHydrated(true);
      }
    },
    [applyProductPage],
  );

  const refresh = useCallback(async (): Promise<DemoProduct[] | null> => {
    if (!LIVE_CATALOGUE_CONNECTED) {
      setState({ status: "local" });
      setRemoteCategories([]);
      setHydrated(true);
      return listCatalogProducts();
    }

    catalogActivated.current = true;

    // Latest-request-wins: cancel any in-flight catalogue download.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const id = ++requestId.current;
    galleryInFlight.current.clear();
    subcategoryCache.current.clear();
    subcategoryInFlight.current.clear();

    const memoryProducts = readCatalogMemorySnapshot(PRODUCTS_COMPANY);
    const memoryCategories = readCategoriesMemorySnapshot(PRODUCTS_COMPANY);
    if (memoryProducts) {
      productsRef.current = memoryProducts;
      setState({ status: "ready", products: memoryProducts });
      setHydrated(true);
    }
    if (memoryCategories) {
      setRemoteCategories(memoryCategories);
    }

    setState((prev) => {
      const fromPrev = productsFromState(prev);
      const cached = fromPrev.length > 0 ? fromPrev : (memoryProducts ?? []);
      if (cached.length > 0) {
        return { status: "refreshing", products: cached };
      }
      return { status: "loading" };
    });

    const categoriesPromise = fetchCategories(PRODUCTS_COMPANY, {
      signal: controller.signal,
    });

    // Page 1 first so Home can appear before the rest of the catalogue downloads.
    const result = await fetchProducts(PRODUCTS_COMPANY, {
      signal: controller.signal,
      force: true,
      maxPages: 1,
      onPage: (products, meta) =>
        applyProductPage(id, controller, products, meta),
    });

    if (id !== requestId.current || controller.signal.aborted) {
      return null;
    }

    if (result.ok === false && result.cancelled) {
      setLoadingMore(false);
      setState((prev) => {
        const kept = productsFromState(prev);
        if (kept.length > 0) {
          return prev.status === "loading" ? { status: "ready", products: kept } : prev;
        }
        return { status: "idle" };
      });
      if (productsRef.current.length === 0) {
        catalogActivated.current = false;
      }
      void categoriesPromise.then((categoriesResult) => {
        if (id !== requestId.current || controller.signal.aborted) {
          return;
        }
        if (categoriesResult.ok) {
          setRemoteCategories(categoriesResult.categories);
        }
      });
      return null;
    }

    if (!result.ok) {
      setState((prev) => ({
        status: "error",
        message: result.message,
        products: productsFromState(prev),
      }));
      setHydrated(true);
      setLoadingMore(false);
      void categoriesPromise.then((categoriesResult) => {
        if (id !== requestId.current || controller.signal.aborted) {
          return;
        }
        if (categoriesResult.ok) {
          setRemoteCategories(categoriesResult.categories);
        }
      });
      return null;
    }

    productsRef.current = result.products;
    setState({ status: "ready", products: result.products });
    setHydrated(true);

    if (result.hasMore) {
      setLoadingMore(true);
      void continueCatalogPages(id, controller);
    } else {
      setLoadingMore(false);
    }

    void categoriesPromise.then((categoriesResult) => {
      if (id !== requestId.current || controller.signal.aborted) {
        return;
      }
      if (categoriesResult.ok) {
        setRemoteCategories(categoriesResult.categories);
      }
    });
    return result.products;
  }, [applyProductPage, continueCatalogPages]);

  const ensureCatalogLoaded = useCallback(() => {
    if (!LIVE_CATALOGUE_CONNECTED) {
      return;
    }
    const awaitingFirstPaint =
      stateRef.current.status === "idle" &&
      !hydratedRef.current &&
      productsFromState(stateRef.current).length === 0;
    if (catalogActivated.current && !awaitingFirstPaint) {
      return;
    }
    catalogActivated.current = true;
    void refresh();
  }, [refresh]);

  const loadProductGalleryImages = useCallback(
    async (productId: string): Promise<ImageSource[]> => {
      const id = productId.trim();
      if (!LIVE_CATALOGUE_CONNECTED || !id) {
        return [];
      }
      const existing = galleryInFlight.current.get(id);
      if (existing) {
        return existing;
      }

      const promise = (async () => {
        const result = await fetchProductImages(id, PRODUCTS_COMPANY);
        if (!result.ok) {
          return [];
        }
        setState((prev) => {
          const current = productsFromState(prev);
          if (current.length === 0) {
            return prev;
          }
          let changed = false;
          const products = current.map((product) => {
            if (product.id !== id) {
              return product;
            }
            const merged = result.primaryImage
              ? mergeGalleryImages(result.primaryImage, result.images)
              : mergeGalleryImages(product.image, result.images);
            const unchanged = merged.length === product.images.length &&
              merged.every((source, index) => imageKey(source) === imageKey(product.images[index]!));
            if (unchanged) {
              return product;
            }
            changed = true;
            return { ...product, images: merged };
          });
          if (!changed) {
            return prev;
          }
          if (prev.status === "ready" || prev.status === "refreshing") {
            return { ...prev, products };
          }
          if (prev.status === "error") {
            return { ...prev, products };
          }
          return prev;
        });
        return result.primaryImage
          ? [result.primaryImage, ...result.images]
          : result.images;
      })().finally(() => {
        galleryInFlight.current.delete(id);
      });

      galleryInFlight.current.set(id, promise);
      return promise;
    },
    [],
  );

  const loadSubcategories = useCallback(
    async (categoryName: string): Promise<LiveSubcategoryRecord[]> => {
      const name = categoryName.trim();
      if (!LIVE_CATALOGUE_CONNECTED || !name) {
        return [];
      }
      // Isolate cache by company so store switches never reuse another tenant's rows.
      const cacheKey = `${PRODUCTS_COMPANY.trim().toLowerCase()}|${name.toLowerCase()}`;
      const cached = subcategoryCache.current.get(cacheKey);
      if (cached) {
        return cached;
      }
      const inFlight = subcategoryInFlight.current.get(cacheKey);
      if (inFlight) {
        return inFlight;
      }
      const promise = (async () => {
        const result = await fetchSubcategories(name, PRODUCTS_COMPANY);
        if (!result.ok) {
          // Do not cache transport/API failures so a later tap can retry.
          return [];
        }
        subcategoryCache.current.set(cacheKey, result.subcategories);
        return result.subcategories;
      })().finally(() => {
        subcategoryInFlight.current.delete(cacheKey);
      });
      subcategoryInFlight.current.set(cacheKey, promise);
      return promise;
    },
    [],
  );

  const liveProductsRef = useRef<DemoProduct[]>([]);
  const liveEnabledRef = useRef(liveEnabled);

  useEffect(() => {
    liveProductsRef.current = productsFromState(state);
    liveEnabledRef.current = liveEnabled;
  }, [liveEnabled, state]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const findProduct = useCallback((id: string) => {
    const needle = String(id ?? "").trim();
    if (!needle) {
      return undefined;
    }
    if (liveEnabledRef.current) {
      return liveProductsRef.current.find((product) => product.id === needle);
    }
    return findDemoProduct(needle);
  }, []);

  const listShelves = useCallback((requestedId?: string) => {
    if (liveEnabledRef.current) {
      const liveProducts = liveProductsRef.current;
      return liveProducts.length > 0
        ? buildLiveShelves(liveProducts, requestedId)
        : [];
    }
    return listShopShelves(requestedId);
  }, []);

  const relatedProducts = useCallback(
    (productId: string, limit = 4) => {
      if (liveEnabledRef.current) {
        const liveProducts = liveProductsRef.current;
        const current = liveProducts.find((product) => product.id === productId);
        const sameCategory = current?.category
          ? liveProducts.filter(
              (product) =>
                product.id !== productId &&
                product.category === current.category,
            )
          : [];
        const related =
          sameCategory.length > 0
            ? sameCategory.slice(0, limit)
            : liveProducts
                .filter((product) => product.id !== productId)
                .slice(0, limit);
        const shelfName = current?.category ?? "All products";
        const shelfId = current?.category
          ? liveShelfIdForCategory(current.category)
          : LIVE_SHELF_ID;
        return { shelfId, shelfName, products: related };
      }
      return relatedCatalogProducts(productId, limit);
    },
    [],
  );

  const dataValue = useMemo<CatalogDataContextValue>(() => {
    const liveProducts = productsFromState(state);
    return {
      hydrated,
      initialLoading:
        liveEnabled &&
        (state.status === "loading" ||
          (state.status === "idle" && !hydrated)),
      refreshing: state.status === "refreshing",
      loadingMore,
      state,
      products: liveEnabled ? liveProducts : listCatalogProducts(),
      remoteCategories: liveEnabled ? remoteCategories : [],
      message: state.status === "error" ? state.message : null,
    };
  }, [hydrated, liveEnabled, loadingMore, remoteCategories, state]);

  const actionsValue = useMemo<CatalogActionsContextValue>(
    () => ({
      liveEnabled,
      ensureCatalogLoaded,
      refresh,
      findProduct,
      listShelves,
      relatedProducts,
      loadProductGalleryImages,
      loadSubcategories,
    }),
    [
      ensureCatalogLoaded,
      findProduct,
      listShelves,
      liveEnabled,
      loadProductGalleryImages,
      loadSubcategories,
      refresh,
      relatedProducts,
    ],
  );

  const value = useMemo<CatalogContextValue>(
  () => ({ ...actionsValue, ...dataValue }),
    [actionsValue, dataValue],
  );

  return (
    <CatalogActionsContext.Provider value={actionsValue}>
      <CatalogDataContext.Provider value={dataValue}>
        <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
      </CatalogDataContext.Provider>
    </CatalogActionsContext.Provider>
  );
}

export function useCatalog(): CatalogContextValue {
  const value = useContext(CatalogContext);
  if (!value) {
    throw new Error("useCatalog must be used within CatalogProvider");
  }
  return value;
}

/** Catalogue rows and status — avoids re-rendering consumers that only need actions. */
export function useCatalogData(): CatalogDataContextValue {
  const value = useContext(CatalogDataContext);
  if (!value) {
    throw new Error("useCatalogData must be used within CatalogProvider");
  }
  return value;
}

/** Stable catalogue actions — safe for order/history screens during catalogue refresh. */
export function useCatalogActions(): CatalogActionsContextValue {
  const value = useContext(CatalogActionsContext);
  if (!value) {
    throw new Error("useCatalogActions must be used within CatalogProvider");
  }
  return value;
}

/** Triggers deferred live catalogue load for shopping surfaces only. */
export function useEnsureCatalog(): void {
  const { liveEnabled, ensureCatalogLoaded } = useCatalogActions();
  useEffect(() => {
    if (liveEnabled) {
      ensureCatalogLoaded();
    }
  }, [ensureCatalogLoaded, liveEnabled]);
}
