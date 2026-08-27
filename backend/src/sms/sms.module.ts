import { Module } from '@nestjs/common';
import { SmsService } from './sms.service';
import { SmsController } from './sms.controller';
import { TenantModule } from '../tenant/tenant.module';
import { WorkshopModule } from '../workshop/workshop.module';

/**
 * Africa's Talking SMS integration.
 *
 * Imports `TenantModule` and `WorkshopModule` so `SmsController` can
 * look up artisans with recent material requests when forwarding inbound
 * supplier replies.
 */
@Module({
  imports: [TenantModule, WorkshopModule],
  controllers: [SmsController],
  providers: [SmsService],
  exports: [SmsService],
})
export class SmsModule {}
