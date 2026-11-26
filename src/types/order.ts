export const orderStatuses = [
  "placed",
  "confirmed",
  "packing",
  "picked_up",
  "out_for_delivery",
  "delivered",
  "cancelled",
] as const;

export type OrderStatus = (typeof orderStatuses)[number];

export type OrderLine = {
  id: string;
  name: string;
  quantity: number;
  unit?: string;
};

export type DeliveryPartner = {
  name: string;
  status: string;
  phone?: string;
  /** Demo-only rating caption, e.g. "4.8 (1,246)". Never a live rating feed. */
  ratingLabel?: string;
};

export type OrderOffer = {
  title: string;
  detail: string;
};

export type OrderEta = {
  value: string;
  unit: string;
};

/** Delivery pin captured when the customer confirmed the address on the map. */
export type DeliveryCoordinates = {
  latitude: number;
  longitude: number;
};

/**
 * Customer-confirmed delivery data for the delivery partner's app.
 * Built from the confirmed address only — never from live tracking or guesses.
 */
export type DeliveryHandoff = {
  latitude: number;
  longitude: number;
  fullAddress: string;
  houseNumber?: string;
  buildingStreet?: string;
  landmark?: string;
  instructions?: string;
  /** True when the customer pressed Set Delivery Location after reviewing the address. */
  addressConfirmed: boolean;
  coordinateSource: 'gps' | 'map' | 'search' | 'manual' | 'saved';
  /** Reported GPS accuracy radius (m) when the pin came from GPS and was not moved. */
  accuracyMeters?: number;
  /** Opens Google Maps directions to the pin. */
  navigationUrl: string;
};

/** A placed order from a real order source. Fields are omitted when that source has not provided them. */
export type CustomerOrder = {
  id: string;
  placedAtLabel: string;
  status: OrderStatus;
  statusDetail?: string;
  /** Payable total in INR when the order API publishes it. Never invent this client-side. */
  totalAmount?: number;
  /**
   * Human-readable timestamps per status when the order API publishes them.
   * Missing keys stay blank on the My Orders timeline.
   */
  statusAt?: Partial<Record<OrderStatus, string>>;
  eta?: OrderEta;
  addressTitle: string;
  addressLine: string;
  /** Exact delivery pin when the customer's selected address had one. Drives the tracking map. */
  deliveryCoordinates?: DeliveryCoordinates;
  /** Full delivery details for the driver app (pin, address, house/building, landmark, instructions). */
  deliveryHandoff?: DeliveryHandoff;
  items: OrderLine[];
  partner?: DeliveryPartner;
  offer?: OrderOffer;
};

export type ActiveOrderState =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "error"; message: string }
  | { kind: "ready"; order: CustomerOrder };

/**
 * Frontend demo / preview session order.
 * `total` and `paymentLabel` are UI-only fields and are never sent to a payment API.
 */
export type SimulatedOrder = CustomerOrder & {
  total: number;
  paymentLabel: string;
  /** Selected cancel-reason ids when the shopper cancels in preview. */
  cancelReasonIds?: string[];
  /** Preview-only return request captured from the return & refund modal. */
  returnRequested?: boolean;
  returnReasonIds?: string[];
  /** Catalogue line ids included in the return request. */
  returnItemIds?: string[];
  /** Local photo URIs attached as return evidence (preview only — never uploaded to a bank). */
  returnPhotoUris?: string[];
};
