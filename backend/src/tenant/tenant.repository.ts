import { Injectable, Logger } from '@nestjs/common';
import { Prisma, Tenant, TenantStatus } from 'src/generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Prisma-backed persistence layer for tenant (workshop) records.
 *
 * All methods are async because every Prisma query is an I/O operation.
 * The `TenantService` business layer depends only on these method signatures
 * — swapping the database engine requires changing only this file.
 */
@Injectable()
export class TenantRepository {
  private readonly logger = new Logger(TenantRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  // ── Writes ───────────────────────────────────────────────────────────────

  async save(data: Prisma.TenantCreateInput): Promise<Tenant> {
    const tenant = await this.prisma.tenant.create({ data });
    this.logger.log(`Persisted tenant ${tenant.id} (${tenant.phoneNumber})`);
    return tenant;
  }

  /**
   * Applies a partial update to the tenant identified by `id`.
   * Accepts any valid `TenantUpdateInput` — including Prisma atomic ops
   * like `{ increment: n }` for counter fields.
   */
  async update(id: string, data: Prisma.TenantUpdateInput): Promise<Tenant> {
    const tenant = await this.prisma.tenant.update({ where: { id }, data });
    this.logger.debug(`Updated tenant ${id}`);
    return tenant;
  }

  // ── Reads ────────────────────────────────────────────────────────────────

  async findById(id: string): Promise<Tenant | null> {
    return this.prisma.tenant.findUnique({ where: { id } });
  }

  async findByPhone(phoneNumber: string): Promise<Tenant | null> {
    return this.prisma.tenant.findUnique({ where: { phoneNumber } });
  }

  async existsByPhone(phoneNumber: string): Promise<boolean> {
    const count = await this.prisma.tenant.count({ where: { phoneNumber } });
    return count > 0;
  }

  async findAll(): Promise<Tenant[]> {
    return this.prisma.tenant.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async findByStatus(status: TenantStatus): Promise<Tenant[]> {
    return this.prisma.tenant.findMany({ where: { status } });
  }

  async count(): Promise<number> {
    return this.prisma.tenant.count();
  }

  async countByStatus(status: TenantStatus): Promise<number> {
    return this.prisma.tenant.count({ where: { status } });
  }
}
