import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    /**
     * Disable NestJS's built-in body parsers so we can register them
     * explicitly below. Without this flag, the default parsers and our
     * manual ones coexist and can produce unpredictable parse results —
     * which is why AT's urlencoded payload arrives as an empty object.
     */
    bodyParser: false,
  });

  // Africa's Talking sends USSD and SMS callbacks as
  // application/x-www-form-urlencoded. Register urlencoded FIRST.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const express = require('express') as typeof import('express');
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  console.log(`FundiLink backend listening on port ${port}`);
  console.log(`USSD callback → POST http://localhost:${port}/ussd`);
}

void bootstrap();
