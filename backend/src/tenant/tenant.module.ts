import { Module } from '@nestjs/common';
import { TenantRepository } from './tenant.repository';
import { TenantService } from './tenant.service';
import { TenantContext } from '../common/context/tenant.context';

/**
 * Encapsulates all tenant (workshop) management.
 *
 * Exported providers:
 * - `TenantService`  — used by UssdModule, SmsModule, and AirtimeModule
 *                      to look up, register, and mutate tenant records.
 * - `TenantContext`  — used by any service that needs the currently
 *                      active tenant without threading it through params.
 */
@Module({
  providers: [TenantRepository, TenantService, TenantContext],
  exports: [TenantService, TenantContext],
})
export class TenantModule {}
