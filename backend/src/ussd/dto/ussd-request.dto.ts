/**
 * Shape of the POST body that Africa's Talking sends to our USSD callback.
 *
 * AT sends these as `application/x-www-form-urlencoded`, not JSON.
 * NestJS parses this automatically when `urlencoded` body parsing is
 * enabled in `main.ts`.
 *
 * Field reference: https://developers.africastalking.com/docs/ussd/handling
 */
export class UssdRequestDto {
  /** Stable for the lifetime of a single USSD call. Use as the session key. */
  sessionId: string;

  /** The shortcode the user dialed — e.g. "*384*99#". */
  serviceCode: string;

  /**
   * Caller's phone number.
   * AT sends it as "+254712345678" (E.164). May occasionally arrive
   * without the leading "+" on some MNOs — normalize before use.
   */
  phoneNumber: string;

  /**
   * All inputs entered by the user so far, joined by "*".
   *
   * Examples:
   * - `""` — first request in the session (no input yet).
   * - `"1"` — user typed "1" and pressed Send.
   * - `"1*Kamau Welding*Nairobi"` — three inputs deep.
   *
   * Split on "*" and filter empty strings to get the `parts` array.
   */
  text: string;
}
