import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  /**
   * Africa's Talking sends USSD and SMS callbacks as
   * `application/x-www-form-urlencoded`, NOT JSON.
   * Enable both parsers so NestJS handles both formats.
   */
  app.use(require('express').urlencoded({ extended: true }));
  app.use(require('express').json());

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  console.log(`FundiLink backend running on port ${port}`);
  console.log(`USSD callback endpoint: POST /ussd`);
}

void bootstrap();
