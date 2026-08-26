import { Injectable, Logger } from '@nestjs/common';
import { WorkshopRepository } from './workshop.repository';
import {
  IOrder,
  IProductionLog,
  IMaterialRequest,
  OrderStatus,
} from '../common/interfaces';

@Injectable()
export class WorkshopService {
  private readonly logger = new Logger(WorkshopService.name);

  constructor(private readonly repo: WorkshopRepository) {}

  // ── Orders ───────────────────────────────────────────────────────────────

  createOrder(params: {
    tenantId: string;
    customerPhone: string;
    item: string;
    price: number;
  }): IOrder {
    const order: IOrder = {
      id: crypto.randomUUID(),
      tenantId: params.tenantId,
      customerPhone: this.normalizePhone(params.customerPhone),
      item: params.item.trim(),
      price: params.price,
      status: OrderStatus.PENDING,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.repo.saveOrder(order);
    this.logger.log(
      `Order ${order.id} created for tenant ${params.tenantId} — ${params.item}`,
    );
    return order;
  }

  /**
   * Returns the most-recent orders for a tenant, newest first.
   * `limit` defaults to 5 — enough for a USSD screen without overflow.
   */
  getRecentOrders(tenantId: string, limit = 5): IOrder[] {
    return this.repo
      .findOrdersByTenant(tenantId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  /**
   * Returns a specific order by its 1-based position in the recent list.
   * This matches how the USSD screen shows "1. Gate  2. Table ..." and
   * the user enters "1" or "2" to pick one.
   */
  getOrderByPosition(tenantId: string, position: number): IOrder | undefined {
    const recent = this.getRecentOrders(tenantId);
    return recent[position - 1];
  }

  updateOrderStatus(
    tenantId: string,
    orderId: string,
    status: OrderStatus,
  ): IOrder | undefined {
    return this.repo.updateOrderStatus(tenantId, orderId, status);
  }

  countOrders(tenantId: string): number {
    return this.repo.findOrdersByTenant(tenantId).length;
  }

  /**
   * Returns the deduplicated list of customer phone numbers derived from
   * all orders for this tenant. Every customer who has ever placed an
   * order is automatically added — no manual contact management needed.
   */
  getCustomerPhones(tenantId: string): string[] {
    return this.repo.getUniqueCustomerPhones(tenantId);
  }

  /** Convenience accessor used by the USSD promo preview screen. */
  getCustomerCount(tenantId: string): number {
    return this.getCustomerPhones(tenantId).length;
  }

  // ── Production logs ──────────────────────────────────────────────────────

  logProduction(params: {
    tenantId: string;
    item: string;
    quantity: number;
  }): IProductionLog {
    const log: IProductionLog = {
      id: crypto.randomUUID(),
      tenantId: params.tenantId,
      item: params.item.trim(),
      quantity: params.quantity,
      loggedAt: new Date(),
    };
    this.repo.saveProductionLog(log);
    this.logger.log(
      `Production logged for tenant ${params.tenantId}: ${params.quantity}x ${params.item}`,
    );
    return log;
  }

  getTodayProductionSummary(tenantId: string): string {
    const today = new Date();
    const todayLogs = this.repo
      .findLogsByTenant(tenantId)
      .filter((l) => this.isToday(l.loggedAt, today));

    if (todayLogs.length === 0) return 'Nothing logged today.';

    return todayLogs
      .map((l) => `${l.quantity}x ${l.item}`)
      .join(', ');
  }

  // ── Material requests ────────────────────────────────────────────────────

  requestMaterial(params: {
    tenantId: string;
    material: string;
    quantity: string;
  }): IMaterialRequest {
    const req: IMaterialRequest = {
      id: crypto.randomUUID(),
      tenantId: params.tenantId,
      material: params.material.trim(),
      quantity: params.quantity.trim(),
      requestedAt: new Date(),
    };
    this.repo.saveMaterialRequest(req);
    this.logger.log(
      `Material request for tenant ${params.tenantId}: ${params.quantity} of ${params.material}`,
    );
    return req;
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  private normalizePhone(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('254')) return `+${digits}`;
    if (digits.startsWith('0')) return `+254${digits.slice(1)}`;
    return `+${digits}`;
  }

  private isToday(date: Date, now: Date): boolean {
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  }
}
