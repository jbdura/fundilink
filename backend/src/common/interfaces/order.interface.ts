export enum OrderStatus {
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
  COMPLETE = 'complete',
}

export interface IOrder {
  id: string;
  /** Scopes the order to a specific workshop. */
  tenantId: string;
  /** E.164 format — used to send status update SMS. */
  customerPhone: string;
  /** Free-text description, e.g. "Custom steel gate 6x4". */
  item: string;
  /** Price agreed with the customer, in KES. */
  price: number;
  status: OrderStatus;
  createdAt: Date;
  updatedAt: Date;
}
