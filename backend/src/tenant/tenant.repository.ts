import { Injectable, Logger } from '@nestjs/common';
import { Tenant } from './entities/tenant.entity';
import { TenantStatus } from '../common/interfaces/tenant.interface';

/**
 * In-memory store for tenant records.
 *
 * Two indices are maintained:
 * - `byId`    — primary key lookup by UUID.
 * - `byPhone` — secondary index for USSD/SMS identification (E.164 phone).
 *
 * Swap this class for a `PrismaRepository` or `TypeORMRepository` when
 * a persistent database is introduced. The `TenantService` depends only
 * on the method signatures, not on this implementation.
 */
@Injectable()
export class TenantRepository {
  private readonly logger = new Logger(TenantRepository.name);

  private readonly byId = new Map<string, Tenant>();
  private readonly byPhone = new Map<string, string>(); // phone → id

  // ── Writes ──────────────────────────────────────────────────────────────

  save(tenant: Tenant): Tenant {
    this.byId.set(tenant.id, tenant);
    this.byPhone.set(tenant.phoneNumber, tenant.id);
    this.logger.log(`Persisted tenant ${tenant.id} (${tenant.phoneNumber})`);
    return tenant;
  }

  update(tenant: Tenant): Tenant {
    if (!this.byId.has(tenant.id)) {
      throw new Error(`Tenant ${tenant.id} not found — cannot update.`);
    }
    this.byId.set(tenant.id, tenant);
    this.logger.debug(`Updated tenant ${tenant.id}`);
    return tenant;
  }

  // ── Reads ───────────────────────────────────────────────────────────────

  findById(id: string): Tenant | undefined {
    return this.byId.get(id);
  }

  findByPhone(phoneNumber: string): Tenant | undefined {
    const id = this.byPhone.get(phoneNumber);
    return id ? this.byId.get(id) : undefined;
  }

  existsByPhone(phoneNumber: string): boolean {
    return this.byPhone.has(phoneNumber);
  }

  findAll(): Tenant[] {
    return Array.from(this.byId.values());
  }

  findByStatus(status: TenantStatus): Tenant[] {
    return this.findAll().filter((t) => t.status === status);
  }

  count(): number {
    return this.byId.size;
  }
}
