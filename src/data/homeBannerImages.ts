import type { ImageSource } from 'expo-image';

/**
 * Full-bleed home hero photography.
 * Kept in a dedicated module so unit tests can import banner copy without loading binary assets.
 */
export type HomeBannerImageKey = 'fresh' | 'dairy' | 'pantry' | 'snacks';

const IMAGES: Record<HomeBannerImageKey, ImageSource> = {
  fresh: require('@/assets/images/home/banners/banner-fresh-produce.jpg'),
  dairy: require('@/assets/images/home/banners/banner-dairy-essentials.jpg'),
  pantry: require('@/assets/images/home/banners/banner-pantry-staples.jpg'),
  snacks: require('@/assets/images/home/banners/banner-snacks-drinks.jpg'),
};

export function homeBannerImage(key: HomeBannerImageKey | undefined): ImageSource | undefined {
  if (!key) {
    return undefined;
  }
  return IMAGES[key];
}
