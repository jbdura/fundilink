import { Injectable, Logger } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { ITenant } from '../interfaces/tenant.interface';

/**
 * Request-scoped tenant accessor, backed by `nestjs-cls`.
 *
 * Once the USSD handler resolves the caller's tenant (by phone number),
 * it calls `set()` once. Every downstream service — SMS, Airtime,
 * stock, orders — calls `get()` or `getOrFail()` without needing the
 * phone number passed explicitly through every method signature.
 *
 * This keeps services decoupled from the transport layer (USSD vs SMS).
 */

const TENANT_KEY = 'FUNDILINK_CURRENT_TENANT';

@Injectable()
export class TenantContext {
  private readonly logger = new Logger(TenantContext.name);

  constructor(private readonly cls: ClsService) {}

  /**
   * Binds a tenant to the current async context.
   * Call this once per inbound USSD or SMS request, right after auth.
   */
  set(tenant: ITenant): void {
    this.cls.set(TENANT_KEY, tenant);
    this.logger.debug(`Tenant context set → ${tenant.workshopName}`);
  }

  /**
   * Returns the tenant for the current request, or `undefined` if
   * the context hasn't been populated yet (e.g., during onboarding).
   */
  get(): ITenant | undefined {
    return this.cls.get<ITenant>(TENANT_KEY);
  }

  /**
   * Returns the tenant or throws if the context is empty.
   * Use this inside handlers that require an authenticated tenant.
   */
  getOrFail(): ITenant {
    const tenant = this.get();
    if (!tenant) {
      throw new Error(
        'TenantContext is empty. Ensure the USSD/SMS handler populated it before calling getOrFail().',
      );
    }
    return tenant;
  }

  /** True when a tenant is present in the current request context. */
  isSet(): boolean {
    return !!this.get();
  }
}
