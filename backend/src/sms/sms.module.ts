import { Module } from '@nestjs/common';
import { SmsService } from './sms.service';

/**
 * Africa's Talking SMS API integration.
 *
 * Exported so any module that needs to send an SMS (UssdModule,
 * AirtimeModule) can inject `SmsService` directly.
 */
@Module({
  providers: [SmsService],
  exports: [SmsService],
})
export class SmsModule {}
