import { Module } from '@nestjs/common';
import { UssdController } from './ussd.controller';
import { UssdService } from './ussd.service';
import { TenantModule } from '../tenant/tenant.module';
import { WorkshopModule } from '../workshop/workshop.module';
import { SmsModule } from '../sms/sms.module';
import { AirtimeModule } from '../airtime/airtime.module';

/**
 * The primary entry point for all user interaction.
 *
 * Imports every domain module it needs so `UssdService` can orchestrate
 * tenant auth, workshop data writes, SMS notifications, and airtime rewards
 * in a single request-response cycle.
 */
@Module({
  imports: [TenantModule, WorkshopModule, SmsModule, AirtimeModule],
  controllers: [UssdController],
  providers: [UssdService],
})
export class UssdModule {}
