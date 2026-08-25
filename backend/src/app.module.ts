import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TenantModule } from './tenant/tenant.module';
import { UssdModule } from './ussd/ussd.module';
import { SmsModule } from './sms/sms.module';
import { AirtimeModule } from './airtime/airtime.module';

@Module({
  imports: [TenantModule, UssdModule, SmsModule, AirtimeModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
