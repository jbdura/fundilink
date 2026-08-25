import {
  Controller,
  Post,
  Body,
  HttpCode,
  Header,
  Logger,
} from '@nestjs/common';
import { UssdService } from './ussd.service';
import { UssdRequestDto } from './dto/ussd-request.dto';

/**
 * Receives USSD callback POST requests from Africa's Talking.
 *
 * AT sends the body as `application/x-www-form-urlencoded`.
 * NestJS parses this automatically because `app.useBodyParser('urlencoded')`
 * is enabled in `main.ts`.
 *
 * The response MUST be plain text — either `CON <text>` or `END <text>`.
 * Returning JSON or HTML breaks the USSD session on the handset.
 */
@Controller('ussd')
export class UssdController {
  private readonly logger = new Logger(UssdController.name);

  constructor(private readonly ussdService: UssdService) {}

  @Post()
  @HttpCode(200)
  @Header('Content-Type', 'text/plain')
  handle(@Body() dto: UssdRequestDto): string {
    this.logger.log(
      `USSD callback — session=${dto.sessionId} phone=${dto.phoneNumber}`,
    );
    return this.ussdService.handle(dto);
  }
}
