/**
 * In-flight state for a single USSD session.
 *
 * Africa's Talking sends each request with a `sessionId` that is stable
 * for the lifetime of the call. We use that ID as the store key.
 *
 * AT does NOT carry state between requests — `text` accumulates all prior
 * inputs as a "*"-delimited string (e.g., "1*Kamau Welding*Nairobi").
 * We parse that here and store intermediate results in `data` so each
 * handler only reads the current step's value.
 */

export enum UssdSessionStep {
  // ── Onboarding flow (new caller, no account) ──────────────────────────
  ONBOARDING_WORKSHOP_NAME = 'ONBOARDING_WORKSHOP_NAME',
  ONBOARDING_LOCATION = 'ONBOARDING_LOCATION',
  ONBOARDING_PIN_CREATE = 'ONBOARDING_PIN_CREATE',
  ONBOARDING_PIN_CONFIRM = 'ONBOARDING_PIN_CONFIRM',

  // ── Auth flow (returning caller) ───────────────────────────────────────
  AUTH_PIN = 'AUTH_PIN',

  // ── Main dashboard (post-auth) ─────────────────────────────────────────
  MAIN_MENU = 'MAIN_MENU',
}

export interface IUssdSession {
  /** Stable across the entire USSD call; provided by Africa's Talking. */
  sessionId: string;

  /** Caller's MSISDN in E.164 format. */
  phoneNumber: string;

  /** Current position in the menu state machine. */
  step: UssdSessionStep;

  /**
   * Scratch-pad for data collected mid-flow (e.g., workshop name before
   * the tenant record is persisted). Cleared on session end.
   */
  data: Record<string, string>;

  /**
   * Set once the tenant authenticates. Null for unauthenticated sessions
   * (i.e., during onboarding and the PIN step).
   */
  tenantId: string | null;

  createdAt: Date;
  lastUpdatedAt: Date;
}
