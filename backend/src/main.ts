/**
 * Load `.env` before anything else — including NestJS module imports —
 * so every `process.env.*` read in services picks up the file values.
 * `dotenv.config()` is a no-op when variables are already set in the
 * environment (e.g., in CI or production), so it is safe to call always.
 */
import * as dotenv from 'dotenv';
dotenv.config();

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    /**
     * Disable NestJS's built-in body parsers so we control the order.
     * Without this flag the default parsers and our manual ones coexist
     * and can produce unpredictable results for urlencoded payloads.
     */
    bodyParser: false,
  });

  /**
   * Africa's Talking sends USSD and SMS callbacks as
   * `application/x-www-form-urlencoded`. Register urlencoded FIRST so
   * AT payloads are parsed before the JSON parser runs.
   */
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const express = require('express') as typeof import('express');
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  const apiKey  = process.env.AT_API_KEY  ?? '';
  const username = process.env.AT_USERNAME ?? '';
  const env      = process.env.AT_ENVIRONMENT ?? 'sandbox';

  const maskedKey = apiKey.length > 8
    ? `${apiKey.slice(0, 4)}...${apiKey.slice(-4)} (${apiKey.length} chars)`
    : apiKey.length === 0 ? '(NOT SET — check .env)' : '(too short to mask)';

  console.log(`\nFundiLink backend listening on port ${port}`);
  console.log(`AT environment : ${env}`);
  console.log(`AT username    : ${username || '(NOT SET — check .env)'}`);
  console.log(`AT API key     : ${maskedKey}`);
  console.log(`USSD code      : ${process.env.AT_USSD_CODE ?? '*384*91998#'}`);
  console.log(`USSD callback  : ${process.env.NGROK_URL ?? 'http://localhost:' + port}/ussd\n`);
}

void bootstrap();
