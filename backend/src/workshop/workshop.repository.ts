import { Injectable } from '@nestjs/common';
import { IOrder, IProductionLog, IMaterialRequest, OrderStatus } from '../common/interfaces';

/**
 * In-memory store for all per-tenant workshop data:
 * orders, production logs, and material requests.
 *
 * All collections are keyed by `tenantId` so lookups stay O(1)
 * for the common case (a tenant viewing their own data).
 */
@Injectable()
export class WorkshopRepository {
  // Map<tenantId, IOrder[]>
  private readonly orders = new Map<string, IOrder[]>();

  // Map<tenantId, IProductionLog[]>
  private readonly productionLogs = new Map<string, IProductionLog[]>();

  // Map<tenantId, IMaterialRequest[]>
  private readonly materialRequests = new Map<string, IMaterialRequest[]>();

  // ── Orders ───────────────────────────────────────────────────────────────

  saveOrder(order: IOrder): IOrder {
    const list = this.orders.get(order.tenantId) ?? [];
    list.push(order);
    this.orders.set(order.tenantId, list);
    return order;
  }

  findOrdersByTenant(tenantId: string): IOrder[] {
    return this.orders.get(tenantId) ?? [];
  }

  findOrderById(tenantId: string, orderId: string): IOrder | undefined {
    return this.findOrdersByTenant(tenantId).find((o) => o.id === orderId);
  }

  updateOrderStatus(
    tenantId: string,
    orderId: string,
    status: OrderStatus,
  ): IOrder | undefined {
    const list = this.orders.get(tenantId);
    if (!list) return undefined;
    const order = list.find((o) => o.id === orderId);
    if (!order) return undefined;
    order.status = status;
    order.updatedAt = new Date();
    return order;
  }

  // ── Production logs ──────────────────────────────────────────────────────

  saveProductionLog(log: IProductionLog): IProductionLog {
    const list = this.productionLogs.get(log.tenantId) ?? [];
    list.push(log);
    this.productionLogs.set(log.tenantId, list);
    return log;
  }

  findLogsByTenant(tenantId: string): IProductionLog[] {
    return this.productionLogs.get(tenantId) ?? [];
  }

  // ── Material requests ────────────────────────────────────────────────────

  saveMaterialRequest(req: IMaterialRequest): IMaterialRequest {
    const list = this.materialRequests.get(req.tenantId) ?? [];
    list.push(req);
    this.materialRequests.set(req.tenantId, list);
    return req;
  }

  findMaterialRequestsByTenant(tenantId: string): IMaterialRequest[] {
    return this.materialRequests.get(tenantId) ?? [];
  }

  // ── Customer list ────────────────────────────────────────────────────────

  /**
   * Returns every unique, non-empty customer phone number stored across
   * all orders for this tenant. Used by the promo SMS flow to build the
   * recipient list without needing a separate contacts table.
   *
   * Deduplication is done with a `Set` so a customer who placed three
   * orders only receives one promo message.
   */
  getUniqueCustomerPhones(tenantId: string): string[] {
    const all = this.findOrdersByTenant(tenantId)
      .map((o) => o.customerPhone)
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0);
    return [...new Set(all)];
  }
}
