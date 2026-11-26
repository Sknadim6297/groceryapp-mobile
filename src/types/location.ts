export type LocationSource = "gps" | "manual" | "saved" | "search" | "map";
export type DeliveryLocation = {
  id: string;
  label: string;
  addressLine1: string;
  landmark?: string;
  /** House / flat number typed by the customer. Never derived from GPS or geocoding. */
  houseNumber?: string;
  /** Building / floor typed by the customer. Never derived from GPS or geocoding. */
  buildingStreet?: string;
  /** Road / street line as geocoded or typed, kept so `addressLine1` can be recomposed. */
  streetName?: string;
  /** Delivery instructions typed by the customer (gate code, ring bell, ...). */
  instructions?: string;
  /**
   * True once the customer reviewed the address and confirmed the pin ("Set Delivery Location").
   * False/absent means the text is an approximate geocode or search hit.
   */
  addressConfirmed?: boolean;
  /** Area / locality when known. */
  locality?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  source: LocationSource;
  approximate?: boolean;
  accuracyMeters?: number;
  fixAgeMs?: number;
  fixKind?:
    | "watched-gps"
    | "fresh-gps"
    | "last-known"
    | "network-or-coarse"
    | "map-pin"
    | "search"
    | "manual"
    | "saved";
  fixNote?: string;
};

export type ManualAddressInput = {
  addressLine1: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
};

/** Search hit shown on Select Delivery Location. */
export type LocationSearchResult = {
  id: string;
  title: string;
  subtitle: string;
  location: DeliveryLocation;
};
