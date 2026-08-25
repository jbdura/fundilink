import { Injectable, Logger } from '@nestjs/common';

/**
 * Thin wrapper around the Africa's Talking SMS API.
 *
 * All outbound SMS in FundiLink (order alerts, material notices,
 * registration confirmations, bulk promos) go through this service.
 *
 * AT API reference: https://developers.africastalking.com/docs/sms/sending
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  private readonly apiKey = process.env.AT_API_KEY ?? '';
  private readonly username = process.env.AT_USERNAME ?? 'sandbox';
  private readonly senderId = process.env.AT_SENDER_ID ?? undefined;
  private readonly apiUrl =
    'https://api.africastalking.com/version1/messaging';

  // ── Core send ────────────────────────────────────────────────────────────

  /**
   * Sends a single SMS to one recipient.
   *
   * `to` must be in E.164 format (e.g., `+254712345678`).
   * Returns `true` when AT accepts the message, `false` on error.
   * Failures are logged but not re-thrown — SMS is best-effort so a
   * transient API outage doesn't crash the USSD handler.
   */
  async send(to: string, message: string): Promise<boolean> {
    return this.sendBulk([to], message);
  }

  /**
   * Sends the same message to multiple recipients in one AT API call.
   * AT charges per recipient; bulk is more efficient than looping `send()`.
   */
  async sendBulk(recipients: string[], message: string): Promise<boolean> {
    if (recipients.length === 0) return true;

    const body = new URLSearchParams({
      username: this.username,
      to: recipients.join(','),
      message,
    });

    if (this.senderId) body.set('from', this.senderId);

    this.logger.log(
      `Sending SMS to ${recipients.length} recipient(s): "${message.slice(0, 50)}..."`,
    );

    try {
      const res = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          apiKey: this.apiKey,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      });

      const json = (await res.json()) as { SMSMessageData?: { Message: string } };
      this.logger.debug(`AT SMS response: ${JSON.stringify(json)}`);
      return res.ok;
    } catch (err) {
      this.logger.error(`SMS send failed: ${(err as Error).message}`);
      return false;
    }
  }

  // ── Templated messages ───────────────────────────────────────────────────

  /** Sent to the workshop owner immediately after registration. */
  async sendWelcome(phone: string, workshopName: string): Promise<void> {
    await this.send(
      phone,
      `Welcome to FundiLink! ${workshopName} is now registered. ` +
        `Dial *384*99# anytime to manage orders & stock. - FundiLink`,
    );
  }

  /**
   * Sent to the customer when an artisan creates a new order via USSD.
   * Keeps the customer informed without them needing the app.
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
        `Ref: ${shortId}. You'll get an SMS when it's ready. - FundiLink`,
    );
  }

  /** Sent to the customer when the artisan marks the order as complete. */
  async sendOrderReady(params: {
    customerPhone: string;
    workshopName: string;
    item: string;
  }): Promise<void> {
    await this.send(
      params.customerPhone,
      `Great news! Your ${params.item} at ${params.workshopName} is ready for pickup. ` +
        `Please coordinate with the workshop. - FundiLink`,
    );
  }

  /** Sent to the artisan when a material request is logged. */
  async sendMaterialRequestAck(phone: string, material: string, qty: string): Promise<void> {
    await this.send(
      phone,
      `FundiLink: Your request for ${qty} of ${material} has been logged. ` +
        `Suppliers in your area will contact you shortly.`,
    );
  }

  /**
   * Sends a bulk promotional SMS from the artisan to their customer list.
   * The artisan types the message through the USSD promo flow.
   */
  async sendPromo(recipients: string[], message: string, workshopName: string): Promise<number> {
    const branded = `${message} - ${workshopName} via FundiLink`;
    const ok = await this.sendBulk(recipients, branded);
    return ok ? recipients.length : 0;
  }
}
