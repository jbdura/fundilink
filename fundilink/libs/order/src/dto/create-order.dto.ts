export class CreateOrderDto {
  /** E.164 phone of the customer (e.g. +254711XXXXXX). */
  customerPhone: string;

  /** E.164 phone of the fundi receiving the order. */
  fundiPhone: string;

  productName: string;

  quantity: number;

  /** Unit price in KES. */
  unitPrice: number;

  notes?: string;
}
