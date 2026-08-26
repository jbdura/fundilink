/**
 * Centralized Africa's Talking configuration.
 *
 * All values are resolved from `process.env` at call time (via getters),
 * not at module-load time. This guarantees that `dotenv.config()` in
 * `main.ts` has already populated `process.env` before any value is read,
 * regardless of import order.
 *
 * ## Sandbox vs Live
 *
 * Set `AT_ENVIRONMENT=live` in your `.env` to route requests to the
 * production AT APIs. The default is `sandbox` so tests never hit
 * real phones or incur charges accidentally.
 *
 * Sandbox API keys and usernames are separate from live credentials.
 * The sandbox username is always `"sandbox"`.
 */
export const atConfig = {
  get isSandbox(): boolean {
    return process.env.AT_ENVIRONMENT !== 'live';
  },

  /** POST endpoint for outbound SMS. */
  get smsUrl(): string {
    return this.isSandbox
      ? 'https://api.sandbox.africastalking.com/version1/messaging'
      : 'https://api.africastalking.com/version1/messaging';
  },

  /** POST endpoint for airtime distribution. */
  get airtimeUrl(): string {
    return this.isSandbox
      ? 'https://api.sandbox.africastalking.com/version1/airtime/send'
      : 'https://api.africastalking.com/version1/airtime/send';
  },

  /** AT account API key. Found in the AT dashboard → Settings → API Key. */
  get apiKey(): string {
    return process.env.AT_API_KEY ?? '';
  },

  /**
   * AT application username.
   * Sandbox is always `"sandbox"`. Live is the name you chose at signup.
   */
  get username(): string {
    return process.env.AT_USERNAME ?? 'sandbox';
  },

  /**
   * Optional alphanumeric sender ID for SMS (e.g. `FUNDILINK`).
   * Must be registered and approved by AT before use on live.
   * Leave blank in sandbox — the sandbox ignores it.
   */
  get senderId(): string | undefined {
    return process.env.AT_SENDER_ID || undefined;
  },

  /**
   * ISO 4217 currency code for airtime rewards (e.g. `KES`, `UGX`, `TZS`).
   * AT minimum airtime in Kenya is KES 5.
   */
  get currency(): string {
    return process.env.AT_CURRENCY ?? 'KES';
  },

  /**
   * The USSD service code registered on the AT dashboard.
   * Referenced in outbound SMS messages so users know how to dial back.
   * e.g. `*888#`
   */
  get ussdCode(): string {
    return process.env.AT_USSD_CODE ?? '*888#';
  },
};
