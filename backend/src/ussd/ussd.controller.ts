import { Controller, Post, Body, Res, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { UssdService } from './ussd.service';
import { UssdRequestDto } from './dto/ussd-request.dto';

@Controller('ussd')
export class UssdController {
  private readonly logger = new Logger(UssdController.name);

  constructor(private readonly ussdService: UssdService) {}

  @Post()
  async handle(@Body() dto: UssdRequestDto, @Res() res: Response): Promise<void> {
    this.logger.log(
      `USSD callback — session=${dto.sessionId} phone=${dto.phoneNumber}`,
    );

    let body: string;
    try {
      body = await this.ussdService.handle(dto);
    } catch (err) {
      this.logger.error(
        `Unhandled USSD error: ${(err as Error).message}`,
        (err as Error).stack,
      );
      body = 'END An error occurred. Dial again to retry.';
    }

    res.type('text/plain').status(200).send(body);
  }
}
