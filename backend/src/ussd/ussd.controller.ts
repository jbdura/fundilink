import {
  Controller,
  Post,
  Body,
  Res,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { UssdService } from './ussd.service';
import { UssdRequestDto } from './dto/ussd-request.dto';

/**
 * Receives USSD callback POST requests from Africa's Talking.
 *
 * ## Why @Res() instead of @Header() + return string
 *
 * When the handler throws (or NestJS's built-in exception filter fires),
 * the framework tries to write a JSON error body. Combined with the
 * `Content-Type: text/plain` header already on the response, Express
 * emits "Content-Type doesn't match Reply body". Using `@Res()` gives
 * us direct control: we set the content type, status, and body in one
 * call — and the try/catch ensures we always send a valid AT response
 * (`END ...`) even on unexpected errors, so the USSD session closes
 * cleanly instead of hanging on the handset.
 *
 * ## Why no @HttpCode()
 *
 * `@HttpCode()` is ignored when `@Res()` is used without
 * `passthrough: true`. Status 200 is set explicitly via `res.status()`.
 */
@Controller('ussd')
export class UssdController {
  private readonly logger = new Logger(UssdController.name);

  constructor(private readonly ussdService: UssdService) {}

  @Post()
  handle(@Body() dto: UssdRequestDto, @Res() res: Response): void {
    this.logger.log(
      `USSD callback — session=${dto.sessionId} phone=${dto.phoneNumber}`,
    );

    let body: string;

    try {
      body = this.ussdService.handle(dto);
    } catch (err) {
      this.logger.error(
        `Unhandled USSD error: ${(err as Error).message}`,
        (err as Error).stack,
      );
      body = 'END An error occurred. Dial *384*99# to retry.';
    }

    res.type('text/plain').status(200).send(body);
  }
}
