import { Module } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';

import { AppController } from './app.controller';
import { AppService } from './app.service';

import { TenantModule } from './tenant/tenant.module';
import { UssdModule } from './ussd/ussd.module';
import { SmsModule } from './sms/sms.module';
import { AirtimeModule } from './airtime/airtime.module';

@Module({
  imports: [
    /**
     * ClsModule provides continuation-local storage for per-request state.
     *
     * `global: true`         — ClsService is injectable everywhere without
     *                          re-importing this module.
     * `middleware.mount`     — auto-mounts the CLS middleware on all HTTP
     *                          routes so the async context is initialized
     *                          before any controller or service runs.
     * `middleware.generateId`— attaches a unique request ID to each context;
     *                          useful for correlating USSD session logs.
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
    UssdModule,
    SmsModule,
    AirtimeModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
