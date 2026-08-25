export interface IProductionLog {
  id: string;
  tenantId: string;
  /** Item name — e.g. "Steel gate", "Wooden chair". */
  item: string;
  quantity: number;
  loggedAt: Date;
}

export interface IMaterialRequest {
  id: string;
  tenantId: string;
  /** e.g. "Steel rods". */
  material: string;
  /** Free-text quantity with unit — e.g. "50 kg", "20 pieces". */
  quantity: string;
  requestedAt: Date;
}
