const configured = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
const isDevelopmentBuild = typeof __DEV__ !== 'undefined' && __DEV__;

if (isDevelopmentBuild && !configured) {
  throw new Error(
    'EXPO_PUBLIC_API_BASE_URL must be configured for development; refusing to use the production API.',
  );
}

export const LIVE_API_BASE_URL = (
  configured && configured.length > 0 ? configured : 'https://api.jeepci.com'
).replace(/\/+$/, '');


export const API_BASE_URL = LIVE_API_BASE_URL;

export const RETURNS_API = {
  reasons: '/api/values/returns/reasons',
  eligibility: '/api/values/returns/eligibility',
  eligibleOrders: '/api/values/returns/eligible-orders',
  returns: '/api/values/returns',
  orderItems: (orderId: string) => `/api/values/returns/orders/${encodeURIComponent(orderId)}/items`,
  returnDetail: (returnNumber: string) => `/api/values/returns/${encodeURIComponent(returnNumber)}`,
  cancel: (returnNumber: string) => `/api/values/returns/${encodeURIComponent(returnNumber)}/cancel`,
  stageAttachment: '/api/values/returns/attachments/stage',
} as const;

export const SUPPORT_API = {
  settings: '/api/values/support/settings',
  faqCategories: '/api/values/support/faq-categories',
  faqs: '/api/values/support/faqs',
  issueCategories: '/api/values/support/issue-categories',
  tickets: '/api/values/support/tickets',
  orders: '/api/values/support/orders',
  ticketsByOrder: '/api/values/support/tickets/by-order',
  attachments: '/api/values/support/attachments',
} as const;

export const CUSTOMER_API = {
  register: '/api/values/customer/register',
  update: '/api/values/customer/update',
  sendOtp: '/api/values/customer/send-otp',
  resendOtp: '/api/values/customer/resend-otp',
  verifyOtp: '/api/values/customer/verify-otp',
} as const;

/**
 * Split catalogue endpoints (preferred over the old monolithic products payload).
 * - products: list + primary Image1
 * - categories / subcategories: taxonomy
 * - productimages: Image2–Image4 for a ProductId
 */
export const PRODUCTS_API = {
  list: '/api/values/products',
  catalogue: '/api/values/products/catalogue',
} as const;

export const CATEGORIES_API = {
  list: '/api/values/categories',
  /** Binary CatImage — prefer over Base64 list payloads. */
  image: '/api/values/category-image',
} as const;

export const SUBCATEGORIES_API = {
  list: '/api/values/subcategories',
  /** Binary SubcatImage — prefer over Base64 list payloads. */
  image: '/api/values/subcategory-image',
} as const;

export const PRODUCT_IMAGES_API = {
  /** Pass `includeBase64=false` for URL map; default on server remains Base64 for ERP. */
  list: '/api/values/productimages',
} as const;

/**
 * Address book endpoints from the ASP.NET Help page.
 * Samples are unpublished — request/response shapes are inferred from live validation messages.
 */
export const ADDRESS_API = {
  details: '/api/values/AddressDetails',
  update: '/api/values/UpdateAddress',
} as const;

/**
 * Cashfree payment endpoints published on the live ASP.NET Help page.
 * Path spelling `PaymentGatway` matches the server (typo preserved on purpose).
 */
export const PAYMENT_API = {
  create: '/api/values/PaymentGatway',
  placeCOD: '/api/values/PlaceCODOrder',
  verify: '/api/values/VerifyPayment',
} as const;

/**
 * Order summary and details endpoints published on the live ASP.NET Help page.
 */
export const ORDERS_API = {
  summary: '/api/values/CustomerOrderSummary',
  details: '/api/values/GetOrderDetails',
  tracking: '/api/values/GetOrderTracking',
} as const;

export const TRANSACTIONS_API = {
  list: '/api/values/GetCustomerTransactions',
} as const;

export const NOTIFICATIONS_API = {
  list: '/api/values/GetCustomerNotifications',
  markRead: '/api/values/MarkNotificationRead',
  markAllRead: '/api/values/MarkAllNotificationsRead',
  clear: '/api/values/ClearCustomerNotifications',
  registerDevice: '/api/values/RegisterCustomerDevice',
} as const;

export const CUSTOMER_CART_API = {
  get: '/api/cart',
  add: '/api/cart/items/add',
  set: '/api/cart/items/set',
  remove: '/api/cart/items/remove',
  clear: '/api/cart/clear',
  merge: '/api/cart/merge',
  completeOrder: '/api/cart/orders/complete',
} as const;
