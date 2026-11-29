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
