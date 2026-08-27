import { Module } from '@nestjs/common';
import { AirtimeService } from './airtime.service';
import { SmsModule } from '../sms/sms.module';

/**
 * Africa's Talking Airtime API integration.
 *
 * Imports `SmsModule` because `AirtimeService` sends an SMS notification
 * alongside every airtime reward so the artisan gets immediate feedback.
 */
@Module({
  imports: [SmsModule],
  providers: [AirtimeService],
  exports: [AirtimeService],
})
export class AirtimeModule {}
