import { Injectable, Logger } from '@nestjs/common';
import { Order, OrderStatus, ProductionLog, MaterialRequest } from 'src/generated/prisma/client';
import { WorkshopRepository } from './workshop.repository';
import { normalizePhone } from '../common/utils/phone.util';

@Injectable()
export class WorkshopService {
  private readonly logger = new Logger(WorkshopService.name);

  constructor(private readonly repo: WorkshopRepository) {}

  // ── Orders ────────────────────────────────────────────────────────────────

  async createOrder(params: {
    tenantId: string;
    customerPhone: string;
    item: string;
    price: number;
  }): Promise<Order> {
    const order = await this.repo.saveOrder({
      tenantId: params.tenantId,
      customerPhone: normalizePhone(params.customerPhone),
      item: params.item.trim(),
      price: params.price,
    });
    this.logger.log(
      `Order ${order.id} created for tenant ${params.tenantId} — ${params.item}`,
    );
    return order;
  }

  /** Returns the `limit` most-recent orders for a tenant (newest first). */
  async getRecentOrders(tenantId: string, limit = 5): Promise<Order[]> {
    return this.repo.findOrdersByTenant(tenantId, limit);
  }

  /**
   * Returns the order at 1-based `position` in the recent list.
   * This matches how the USSD screen numbers rows: "1. Gate  2. Table …"
   */
  async getOrderByPosition(
    tenantId: string,
    position: number,
  ): Promise<Order | null> {
    const recent = await this.getRecentOrders(tenantId);
    return recent[position - 1] ?? null;
  }

  async updateOrderStatus(
    orderId: string,
    status: OrderStatus,
  ): Promise<Order> {
    return this.repo.updateOrderStatus(orderId, status);
  }

  async countOrders(tenantId: string): Promise<number> {
    return this.repo.countOrders(tenantId);
  }

  async getCustomerPhones(tenantId: string): Promise<string[]> {
    return this.repo.getUniqueCustomerPhones(tenantId);
  }

  async getCustomerCount(tenantId: string): Promise<number> {
    const phones = await this.getCustomerPhones(tenantId);
    return phones.length;
  }

  // ── Production logs ───────────────────────────────────────────────────────

  async logProduction(params: {
    tenantId: string;
    item: string;
    quantity: number;
  }): Promise<ProductionLog> {
    const log = await this.repo.saveProductionLog({
      tenantId: params.tenantId,
      item: params.item.trim(),
      quantity: params.quantity,
    });
    this.logger.log(
      `Production logged for tenant ${params.tenantId}: ${params.quantity}x ${params.item}`,
    );
    return log;
  }

  async getTodayProductionSummary(tenantId: string): Promise<string> {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const logs = await this.repo.findLogsByTenant(tenantId, start);

    if (logs.length === 0) return 'Nothing logged today.';
    return logs.map((l) => `${l.quantity}x ${l.item}`).join(', ');
  }

  // ── Material requests ─────────────────────────────────────────────────────

  async requestMaterial(params: {
    tenantId: string;
    material: string;
    quantity: string;
  }): Promise<MaterialRequest> {
    const req = await this.repo.saveMaterialRequest({
      tenantId: params.tenantId,
      material: params.material.trim(),
      quantity: params.quantity.trim(),
    });
    this.logger.log(
      `Material request for tenant ${params.tenantId}: ${params.quantity} of ${params.material}`,
    );
    return req;
  }

  /**
   * Returns the tenant IDs that have made a material request within the
   * last `hours` hours. Used by the SMS inbound handler to forward supplier
   * replies to the right artisans.
   */
  async getTenantsWithRecentMaterialRequests(hours = 48): Promise<string[]> {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    return this.repo.findTenantIdsWithRecentRequests(since);
  }
}
