import { Module } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';

import { AppController } from './app.controller';
import { AppService } from './app.service';

import { PrismaModule } from './prisma/prisma.module';
import { TenantModule } from './tenant/tenant.module';
import { WorkshopModule } from './workshop/workshop.module';
import { UssdModule } from './ussd/ussd.module';
import { SmsModule } from './sms/sms.module';
import { AirtimeModule } from './airtime/airtime.module';

@Module({
  imports: [
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req: Request) =>
          (req.headers as unknown as Record<string, string>)['x-request-id'] ??
          crypto.randomUUID(),
      },
    }),
    PrismaModule,
    TenantModule,
    WorkshopModule,
    UssdModule,
    SmsModule,
    AirtimeModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
