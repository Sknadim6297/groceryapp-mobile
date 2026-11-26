import type { DeliveryLocation } from '@/types/location';
import type { SavedAddress, SavedAddressDraft } from '@/types/savedAddress';
import { draftSourceFromDeliveryLocation } from '@/utils/addressSelectionRules';
import { composeAddressLine1, displayAddressLabel, emptyAddressDraft } from '@/utils/savedAddressValidation';

function splitLegacyLine(addressLine1: string): { houseNumber: string; buildingStreet: string } {
  const trimmed = addressLine1.trim();
  if (!trimmed) {
    return { houseNumber: '', buildingStreet: '' };
  }
  const comma = trimmed.indexOf(',');
  if (comma > 0 && comma < trimmed.length - 1) {
    return {
      houseNumber: trimmed.slice(0, comma).trim(),
      buildingStreet: trimmed.slice(comma + 1).trim(),
    };
  }
  return { houseNumber: '', buildingStreet: trimmed };
}

function recoverStreetFromPossibleJson(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) {
    return trimmed;
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    for (const key of ['Address', 'address', 'AddressLine1', 'addressLine1', 'AddressLine', 'addressLine']) {
      const value = parsed[key];
      if (typeof value === 'string' && value.trim().length > 0 && !value.trim().startsWith('{')) {
        return value.trim();
      }
    }
  } catch {
    // Incomplete JSON left from an older buggy parse — drop it.
  }
  return '';
}

export function savedAddressToDeliveryLocation(address: SavedAddress): DeliveryLocation {
  const addressLine1 = recoverStreetFromPossibleJson(address.addressLine1);
  const city = cleanSavedPart(address.city) ?? '';
  const state = cleanSavedPart(address.state) ?? '';
  const postalCode = cleanSavedPart(address.postalCode) ?? address.postalCode;
  return {
    id: address.id,
    label: displayAddressLabel(address),
    addressLine1:
      addressLine1 ||
      [cleanSavedPart(address.houseNumber), cleanSavedPart(address.buildingStreet), city, state, postalCode]
        .filter(Boolean)
        .join(', '),
    landmark: cleanSavedPart(address.landmark) ?? undefined,
    locality: cleanSavedPart(address.area) ?? undefined,
    city: city || undefined,
    state: state || undefined,
    postalCode: postalCode || undefined,
    country: address.country,
    latitude: address.latitude,
    longitude: address.longitude,
    source: 'saved',
    fixKind: 'saved',
    // Structured parts the customer typed in the address form. `streetName: ''` marks that
    // `addressLine1` is already the composed "house, building/street" line.
    ...(address.houseNumber || address.buildingStreet
      ? {
          houseNumber: address.houseNumber,
          buildingStreet: address.buildingStreet,
          streetName: '',
        }
      : {}),
    instructions: address.instructions,
    addressConfirmed: true,
  };
}

export function savedAddressToDraft(address: SavedAddress): SavedAddressDraft {
  const split = splitLegacyLine(address.addressLine1);
  return {
    label: address.label,
    customLabel: address.customLabel ?? '',
    houseNumber: address.houseNumber ?? split.houseNumber,
    buildingStreet: address.buildingStreet ?? split.buildingStreet,
    area: address.area ?? '',
    addressLine1: address.addressLine1,
    landmark: address.landmark ?? '',
    city: address.city,
    state: address.state,
    postalCode: address.postalCode,
    instructions: address.instructions ?? '',
    latitude: address.latitude,
    longitude: address.longitude,
    source: address.source,
  };
}

export function deliveryLocationToDraft(location: DeliveryLocation, base?: SavedAddressDraft): SavedAddressDraft {
  const current = base ?? emptyAddressDraft();
  const label =
    location.label === 'Home' || location.label === 'Work'
      ? location.label
      : current.label === 'Home' || current.label === 'Work'
        ? current.label
        : 'Other';
  const split = splitLegacyLine(location.addressLine1 || current.buildingStreet);
  // Locations confirmed on the map screen carry the customer's own house/building details.
  const structured =
    location.houseNumber !== undefined ||
    location.buildingStreet !== undefined ||
    location.streetName !== undefined;
  const structuredBuilding = [location.buildingStreet, location.streetName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(', ');
  return {
    ...current,
    label,
    customLabel: label === 'Other' ? (location.label !== 'Other' ? location.label : current.customLabel) : '',
    houseNumber: structured ? (location.houseNumber ?? current.houseNumber) : current.houseNumber || split.houseNumber,
    buildingStreet: structured
      ? location.buildingStreet !== undefined
        ? structuredBuilding || current.buildingStreet
        : current.buildingStreet || structuredBuilding
      : current.buildingStreet || split.buildingStreet || location.addressLine1 || '',
    instructions: location.instructions ?? current.instructions,
    area: location.locality || current.area,
    addressLine1: location.addressLine1 || composeAddressLine1(current),
    landmark: location.landmark ?? current.landmark,
    city: location.city ?? current.city,
    state: location.state ?? current.state,
    postalCode: location.postalCode ?? current.postalCode,
    latitude: location.latitude ?? current.latitude,
    longitude: location.longitude ?? current.longitude,
    source: draftSourceFromDeliveryLocation(location.source, current.source),
  };
}

function cleanSavedPart(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (
    !trimmed ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('"') ||
    /"[A-Za-z]+"\s*:/.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

export function formatSavedAddressLines(address: SavedAddress): string {
  const street = cleanSavedPart(address.buildingStreet) || cleanSavedPart(address.addressLine1);
  return [
    cleanSavedPart(address.houseNumber),
    street,
    cleanSavedPart(address.area),
    cleanSavedPart(address.landmark),
    cleanSavedPart(address.city),
    cleanSavedPart(address.state),
    cleanSavedPart(address.postalCode),
  ]
    .filter((part): part is string => Boolean(part && part.length > 0))
    .join(', ');
}

/** Normalize draft before persist — compose addressLine1 from structured fields. */
export function finalizeAddressDraft(draft: SavedAddressDraft): SavedAddressDraft {
  return {
    ...draft,
    addressLine1: composeAddressLine1(draft),
    postalCode: draft.postalCode,
  };
}
