import { Injectable, Logger } from '@nestjs/common';
import {
  Order,
  OrderStatus,
  ProductionLog,
  MaterialRequest,
} from 'src/generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Prisma-backed persistence layer for all per-tenant workshop data.
 * Replaces the in-memory Maps from the previous implementation.
 */
@Injectable()
export class WorkshopRepository {
  private readonly logger = new Logger(WorkshopRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  // ── Orders ────────────────────────────────────────────────────────────────

  async saveOrder(data: {
    tenantId: string;
    customerPhone: string;
    item: string;
    price: number;
  }): Promise<Order> {
    return this.prisma.order.create({ data });
  }

  /**
   * Returns orders for a tenant, newest first.
   * `limit` controls how many rows to fetch — keep it small for USSD screens.
   */
  async findOrdersByTenant(tenantId: string, limit = 100): Promise<Order[]> {
    return this.prisma.order.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async updateOrderStatus(
    orderId: string,
    status: OrderStatus,
  ): Promise<Order> {
    return this.prisma.order.update({
      where: { id: orderId },
      data: { status },
    });
  }

  async countOrders(tenantId: string): Promise<number> {
    return this.prisma.order.count({ where: { tenantId } });
  }

  /**
   * Returns deduplicated customer phone numbers across all orders for a
   * tenant. Prisma's `distinct` handles deduplication at the database level.
   */
  async getUniqueCustomerPhones(tenantId: string): Promise<string[]> {
    const rows = await this.prisma.order.findMany({
      where: { tenantId, customerPhone: { not: '' } },
      select: { customerPhone: true },
      distinct: ['customerPhone'],
    });
    return rows.map((r) => r.customerPhone);
  }

  // ── Production logs ───────────────────────────────────────────────────────

  async saveProductionLog(data: {
    tenantId: string;
    item: string;
    quantity: number;
  }): Promise<ProductionLog> {
    return this.prisma.productionLog.create({ data });
  }

  /**
   * Returns production logs for a tenant.
   * Pass `from` to filter to a specific time window (e.g., today's logs).
   */
  async findLogsByTenant(
    tenantId: string,
    from?: Date,
  ): Promise<ProductionLog[]> {
    return this.prisma.productionLog.findMany({
      where: {
        tenantId,
        ...(from ? { loggedAt: { gte: from } } : {}),
      },
      orderBy: { loggedAt: 'desc' },
    });
  }

  // ── Material requests ─────────────────────────────────────────────────────

  async saveMaterialRequest(data: {
    tenantId: string;
    material: string;
    quantity: string;
  }): Promise<MaterialRequest> {
    return this.prisma.materialRequest.create({ data });
  }

  /**
   * Returns tenant IDs that have at least one material request since `since`.
   * Used by the SMS inbound callback to decide who to forward supplier
   * replies to.
   */
  async findTenantIdsWithRecentRequests(since: Date): Promise<string[]> {
    const rows = await this.prisma.materialRequest.findMany({
      where: { requestedAt: { gte: since } },
      select: { tenantId: true },
      distinct: ['tenantId'],
    });
    return rows.map((r) => r.tenantId);
  }
}
