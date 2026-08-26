import { Injectable, Logger } from '@nestjs/common';
import { atConfig } from '../common/config/at.config';

/**
 * Thin wrapper around the Africa's Talking SMS API.
 *
 * All outbound SMS in FundiLink — order alerts, material notices,
 * registration confirmations, bulk promos — go through this service.
 *
 * ## Sandbox vs Live
 *
 * Set `AT_ENVIRONMENT=live` in `.env` to switch to production routing.
 * The default is sandbox, which routes messages to the AT simulator and
 * never delivers to a real handset.
 *
 * AT SMS API reference:
 * https://developers.africastalking.com/docs/sms/sending/bulk
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  // ── Core send ────────────────────────────────────────────────────────────

  /**
   * Sends a single SMS to one recipient.
   *
   * `to` must be in E.164 format (e.g., `+254712345678`).
   * Returns `true` when AT accepts the message, `false` on any error.
   * Failures are logged but never re-thrown — SMS is best-effort, so a
   * transient AT outage does not crash the USSD handler.
   */
  async send(to: string, message: string): Promise<boolean> {
    return this.sendBulk([to], message);
  }

  /**
   * Sends the same message to multiple recipients in one AT API call.
   *
   * AT charges per recipient regardless of whether you use `send()` or
   * `sendBulk()`, but bulk is more efficient (one HTTP round-trip).
   *
   * Endpoint (sandbox): https://api.sandbox.africastalking.com/version1/messaging
   * Endpoint (live):    https://api.africastalking.com/version1/messaging
   *
   * Required headers: `apiKey`, `Accept: application/json`
   * Body (urlencoded): `username`, `to` (comma-separated E.164), `message`, `from` (optional)
   */
  async sendBulk(recipients: string[], message: string): Promise<boolean> {
    if (recipients.length === 0) return true;

    const body = new URLSearchParams({
      username: atConfig.username,
      to: recipients.join(','),
      message,
    });

    // `from` is the registered sender ID (e.g., "FUNDILINK").
    // Omit in sandbox — the sandbox ignores it anyway.
    if (atConfig.senderId) body.set('from', atConfig.senderId);

    this.logger.log(
      `[${atConfig.isSandbox ? 'SANDBOX' : 'LIVE'}] ` +
        `SMS → ${recipients.length} recipient(s): "${message.slice(0, 60)}…"`,
    );

    try {
      const res = await fetch(atConfig.smsUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          apiKey: atConfig.apiKey,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      });

      // Read the body as text first. AT returns plain-text error messages
      // (e.g., "The supplied username is invalid") on auth failures, so
      // calling res.json() directly throws a SyntaxError in those cases.
      const raw = await res.text();

      let json: { SMSMessageData?: { Message: string; Recipients: unknown[] } } | null = null;
      try {
        json = JSON.parse(raw) as typeof json;
      } catch {
        // AT returned a non-JSON body — almost always an auth or quota error.
        this.logger.error(
          `AT SMS rejected (HTTP ${res.status}): ${raw.trim()}\n` +
            `→ Check AT_API_KEY and AT_USERNAME in your .env file.`,
        );
        return false;
      }

      if (!res.ok) {
        this.logger.error(
          `AT SMS non-2xx (HTTP ${res.status}): ${JSON.stringify(json)}`,
        );
        return false;
      }

      this.logger.debug(`AT SMS response: ${JSON.stringify(json)}`);
      return true;
    } catch (err) {
      this.logger.error(`SMS fetch failed: ${(err as Error).message}`);
      return false;
    }
  }

  // ── Templated messages ───────────────────────────────────────────────────

  /** Sent to the workshop owner immediately after successful registration. */
  async sendWelcome(phone: string, workshopName: string): Promise<void> {
    await this.send(
      phone,
      `Welcome to FundiLink! ${workshopName} is now registered. ` +
        `Dial ${atConfig.ussdCode} anytime to manage orders & stock. - FundiLink`,
    );
  }

  /**
   * Sent to the customer when the artisan creates a new order via USSD.
   * Keeps the customer informed without needing the FundiLink app.
   */
  async sendOrderConfirmation(params: {
    customerPhone: string;
    workshopName: string;
    item: string;
    price: number;
    orderId: string;
  }): Promise<void> {
    const shortId = params.orderId.slice(0, 8).toUpperCase();
    await this.send(
      params.customerPhone,
      `Hi! Your order at ${params.workshopName} is confirmed. ` +
        `Item: ${params.item}. Price: KES ${params.price.toLocaleString()}. ` +
        `Ref: ${shortId}. You'll receive an SMS when it's ready. - FundiLink`,
    );
  }

  /** Sent to the customer when the artisan marks an order as complete. */
  async sendOrderReady(params: {
    customerPhone: string;
    workshopName: string;
    item: string;
  }): Promise<void> {
    await this.send(
      params.customerPhone,
      `Great news! Your ${params.item} at ${params.workshopName} is ready for pickup. ` +
        `Coordinate with the workshop to arrange collection. - FundiLink`,
    );
  }

  /** Acknowledgment sent to the artisan when a material request is logged. */
  async sendMaterialRequestAck(
    phone: string,
    material: string,
    qty: string,
  ): Promise<void> {
    await this.send(
      phone,
      `FundiLink: Your request for ${qty} of ${material} has been logged. ` +
        `Suppliers in your area will contact you shortly.`,
    );
  }

  /**
   * Sends a bulk promotional SMS from an artisan to their customer list.
   * The artisan composes the message via the USSD promo flow.
   *
   * Returns the number of recipients the message was accepted for.
   */
  async sendPromo(
    recipients: string[],
    message: string,
    workshopName: string,
  ): Promise<number> {
    const branded = `${message} - ${workshopName} via FundiLink`;
    const ok = await this.sendBulk(recipients, branded);
    return ok ? recipients.length : 0;
  }
}
