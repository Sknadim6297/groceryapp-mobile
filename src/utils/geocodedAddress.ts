/**
 * Pure helpers that turn Android Geocoder (expo-location `reverseGeocodeAsync`) results into a
 * delivery address. Kept free of expo-location so scripts can unit-test them.
 *
 * The geocoder only describes the area around a coordinate: it never changes the coordinate, and
 * its street numbers are the nearest building it knows, not the customer's door. House/flat is
 * always typed by the customer.
 */

export type GeocodedPlace = {
  name?: string | null;
  street?: string | null;
  streetNumber?: string | null;
  district?: string | null;
  city?: string | null;
  subregion?: string | null;
  region?: string | null;
  postalCode?: string | null;
  country?: string | null;
  formattedAddress?: string | null;
};

export type GeocodedAddress = {
  label: string;
  addressLine1: string;
  locality?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  /** True when the locality is backed by the geocoder (district present and not contradicted). */
  localityVerified: boolean;
};

const PLUS_CODE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{0,3}\b/i;
const NUMBER_ONLY = /^[\d\s\-/#.,]+$/;

function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function same(a: string, b: string | null | undefined): boolean {
  return a.length > 0 && a.toLowerCase() === clean(b).toLowerCase();
}

/** A place `name` that is a real area/landmark — not a house number, plus code or admin area. */
function meaningfulName(place: GeocodedPlace): string {
  const name = clean(place.name);
  if (!name || NUMBER_ONLY.test(name) || PLUS_CODE.test(name)) {
    return '';
  }
  if (
    same(name, place.city) ||
    same(name, place.subregion) ||
    same(name, place.region) ||
    same(name, place.country) ||
    same(name, place.postalCode) ||
    same(name, place.streetNumber) ||
    same(name, [place.streetNumber, place.street].filter(Boolean).join(' '))
  ) {
    return '';
  }
  return name;
}

function mostCommonDistrict(places: readonly GeocodedPlace[]): string {
  const counts = new Map<string, { label: string; count: number }>();
  for (const place of places) {
    const district = clean(place.district);
    if (!district) {
      continue;
    }
    const key = district.toLowerCase();
    const entry = counts.get(key) ?? { label: district, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  let best: { label: string; count: number } | null = null;
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count) {
      best = entry;
    }
  }
  return best?.label ?? '';
}

/**
 * Score completeness, plus a bonus when the place agrees with the majority locality — so a wrong
 * neighbourhood is not chosen just because the geocoder listed it first. Ties keep geocoder order.
 */
export function pickBestGeocodedPlace(
  places: readonly GeocodedPlace[],
): { place: GeocodedPlace; index: number } | null {
  const consensus = mostCommonDistrict(places).toLowerCase();
  let best: { place: GeocodedPlace; index: number; score: number } | null = null;
  places.forEach((place, index) => {
    const district = clean(place.district);
    const street = clean(place.street);
    const formatted = clean(place.formattedAddress);
    const formattedParts = formatted ? formatted.split(',').filter((part) => clean(part).length > 0).length : 0;
    const score =
      (street ? 4 : 0) +
      (district ? 3 : 0) +
      (meaningfulName(place) ? 2 : 0) +
      (clean(place.postalCode) ? 1 : 0) +
      (clean(place.city) ? 1 : 0) +
      // Prefer rich formatted lines (road + neighbourhood) over city-only hits.
      (formattedParts >= 4 ? 3 : formattedParts >= 3 ? 2 : formatted ? 1 : 0) +
      (consensus && district.toLowerCase() === consensus ? 2 : 0);
    if (!best || score > best.score) {
      best = { place, index, score };
    }
  });
  const picked = best as { place: GeocodedPlace; index: number; score: number } | null;
  return picked ? { place: picked.place, index: picked.index } : null;
}

/**
 * Street/area line from Android's `formattedAddress`, without the parts shown separately
 * (city, state, PIN, country) and without house numbers or plus codes.
 */
export function streetLineFromFormatted(place: GeocodedPlace): string {
  const formatted = clean(place.formattedAddress);
  if (!formatted) {
    return '';
  }
  const postal = clean(place.postalCode);
  const streetNumber = clean(place.streetNumber);
  const parts = formatted
    .split(',')
    .map((part) => part.trim())
    .map((part) =>
      streetNumber && part.toLowerCase().startsWith(`${streetNumber.toLowerCase()} `)
        ? part.slice(streetNumber.length).trim()
        : part,
    )
    .filter((part) => part.length > 0)
    .filter((part) => !PLUS_CODE.test(part) && !NUMBER_ONLY.test(part))
    .filter((part) => !(postal && part.includes(postal)))
    .filter(
      (part) =>
        !same(part, place.city) &&
        !same(part, place.subregion) &&
        !same(part, place.region) &&
        !same(part, place.country),
    );
  const seen = new Set<string>();
  const unique = parts.filter((part) => {
    const key = part.toLowerCase();
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
  return unique.slice(0, 3).join(', ');
}

export function addressFromGeocodedPlaces(places: readonly GeocodedPlace[]): GeocodedAddress | null {
  const picked = pickBestGeocodedPlace(places);
  if (!picked) {
    return null;
  }
  const { place } = picked;
  const district = clean(place.district);
  const consensus = mostCommonDistrict(places);
  const locality = district || meaningfulName(place) || consensus;
  const street = clean(place.street);
  const city = clean(place.city) || clean(place.subregion);

  const fromFormatted = streetLineFromFormatted(place);
  const fromParts = [street, locality].filter((part, index, all) => part && all.indexOf(part) === index).join(', ');
  const addressLine1 = fromFormatted || fromParts || locality || city;
  if (!addressLine1) {
    return null;
  }

  const disagreeing = places.some((other) => {
    const otherDistrict = clean(other.district);
    return otherDistrict && district && otherDistrict.toLowerCase() !== district.toLowerCase();
  });
  const localityVerified = Boolean(district) && (!disagreeing || same(district, consensus));

  return {
    label: locality || city || 'Selected location',
    addressLine1,
    locality: locality || undefined,
    city: city || undefined,
    state: clean(place.region) || undefined,
    postalCode: clean(place.postalCode) || undefined,
    country: clean(place.country) || undefined,
    localityVerified,
  };
}

/** Compact summary of raw geocoder results for on-device diagnostics. */
export function summarizeGeocodedPlaces(places: readonly GeocodedPlace[], limit = 3): string[] {
  return places.slice(0, limit).map((place) =>
    [
      clean(place.formattedAddress) ||
        [place.name, place.street, place.district, place.city, place.postalCode].map(clean).filter(Boolean).join(' | '),
    ].join(''),
  );
}
