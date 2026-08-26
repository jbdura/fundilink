/**
 * Shape of the POST body AT sends to our SMS inbound callback URL.
 *
 * AT delivers this when someone sends an SMS to our shortcode.
 * All fields arrive as `application/x-www-form-urlencoded`.
 *
 * Reference: https://developers.africastalking.com/docs/sms/notifications
 */
export class SmsInboundDto {
  /** Sender's MSISDN in E.164 format — e.g. "+254712345678". */
  from: string;

  /** Our shortcode — e.g. "20880" or the shared shortcode. */
  to: string;

  /** The SMS text body. */
  text: string;

  /** AT-assigned message ID. */
  id: string;

  /** Delivery timestamp — format: "2021-06-01 12:00:00". */
  date: string;

  /** Only present for premium SMS; links the message to a subscription. */
  linkId?: string;
}
