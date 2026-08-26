import { Module } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';

import { AppController } from './app.controller';
import { AppService } from './app.service';

import { TenantModule } from './tenant/tenant.module';
import { WorkshopModule } from './workshop/workshop.module';
import { UssdModule } from './ussd/ussd.module';
import { SmsModule } from './sms/sms.module';
import { AirtimeModule } from './airtime/airtime.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    /**
     * Provides request-scoped CLS context used by `TenantContext`.
     * `global: true` means ClsService is injectable in every module
     * without re-importing this module.
     */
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

    TenantModule,
    WorkshopModule,
    UssdModule,
    SmsModule,
    AirtimeModule,
    PrismaModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
