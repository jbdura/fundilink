import { Controller, Post, Body, HttpCode, Logger } from '@nestjs/common';
import { SmsService } from './sms.service';
import { SmsInboundDto } from './dto/sms-inbound.dto';
import { TenantService } from '../tenant/tenant.service';
import { WorkshopService } from '../workshop/workshop.service';

/**
 * Handles inbound SMS callbacks from Africa's Talking.
 *
 * ## When this fires
 *
 * AT POSTs to `POST /sms/callback` whenever someone sends an SMS to our
 * shortcode. In FundiLink the primary use case is a supplier replying to
 * a material availability notice (e.g., "I have 50 kg of steel rods
 * available — call 0722 123 456").
 *
 * ## Forwarding logic
 *
 * Because we can't know which specific artisan a supplier is replying to
 * (they all share the same shortcode), we forward the message to every
 * tenant who logged a material request in the last 48 hours. This is a
 * pragmatic hackathon approach — in production you'd embed a request
 * reference code in the outbound supplier notification and parse it here.
 *
 * ## AT response expectation
 *
 * AT expects a `200 OK` with an empty body. Any non-2xx causes AT to
 * retry the delivery up to three times.
 */
@Controller('sms')
export class SmsController {
  private readonly logger = new Logger(SmsController.name);

  constructor(
    private readonly sms: SmsService,
    private readonly tenants: TenantService,
    private readonly workshop: WorkshopService,
  ) {}

  @Post('callback')
  @HttpCode(200)
  async handleInbound(@Body() dto: SmsInboundDto): Promise<void> {
    this.logger.log(
      `Inbound SMS from ${dto.from}: "${dto.text?.slice(0, 80)}"`,
    );

    // Find artisans with pending material requests in the last 48 hours.
    const tenantIds =
      await this.workshop.getTenantsWithRecentMaterialRequests(48);

    if (tenantIds.length === 0) {
      this.logger.debug('No recent material requests — inbound SMS not forwarded.');
      return;
    }

    // Resolve phone numbers for each matching tenant.
    const tenantRecords = await Promise.all(
      tenantIds.map((id) => this.tenants.findById(id)),
    );

    const phones = tenantRecords
      .filter((t): t is NonNullable<typeof t> => t !== null)
      .map((t) => t.phoneNumber);

    if (phones.length === 0) return;

    // Forward the supplier's message to all matching artisans.
    const forward = `Supplier reply (${dto.from}): ${dto.text}`;
    const ok = await this.sms.sendBulk(phones, forward);

    this.logger.log(
      ok
        ? `Forwarded supplier SMS to ${phones.length} artisan(s).`
        : `Failed to forward supplier SMS to ${phones.length} artisan(s).`,
    );
  }
}
