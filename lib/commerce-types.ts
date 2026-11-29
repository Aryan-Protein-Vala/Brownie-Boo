export type OrderLine = {
  slug: string;
  grams: number;
  quantity: number;
  price: number;
};

export type StoreOrder = {
  code: string;
  status: string;
  total: number;
  createdAt: number;
  lines: OrderLine[];
  trackingUrl: string | null;
};

export type CheckoutOutcome = {
  order: StoreOrder;
  tracking: string;
  paymentUrl?: string;
};

export type ShippingDetails = {
  name: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  phone: string;
};

export type CheckoutIdentity = { email: string; shipping: ShippingDetails | null };
export type AccountOrder = StoreOrder & { shipping: ShippingDetails | null };
