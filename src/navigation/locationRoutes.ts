import type { Href } from 'expo-router';

/** Shared routes for the global delivery location system. */
export const locationRoutes = {
  search: '/location' as Href,
  map: '/location-map' as Href,
  manual: '/location-manual' as Href,
  addresses: '/addresses' as Href,
  addressForm: '/address-form' as Href,
};

/** Delivery pick always uses the unified Select Delivery Location screen. */
export function addressesSelectHref(): Href {
  return locationRoutes.search;
}

/** Where the map picker's Change action leads: the full list of search, saved and recent places. */
export function changePickedLocationHref(): Href {
  return locationRoutes.search;
}

export function addressFormSelectHref(): Href {
  return { pathname: '/address-form', params: { mode: 'select' } };
}
