/**
 * Core domain model for a FundiLink tenant (workshop).
 *
 * Each tenant maps to exactly one Jua Kali workshop. The phone number
 * is the primary natural key because it doubles as the USSD and SMS
 * identity — no email or username required.
 */

export enum TenantStatus {
  /** Registered via USSD but PIN setup not yet complete. */
  PENDING = 'pending',
  /** Fully active and able to use all features. */
  ACTIVE = 'active',
  /** Administratively suspended (e.g., payment lapse). */
  SUSPENDED = 'suspended',
}

export enum TenantPlan {
  /** 14-day no-charge trial. */
  TRIAL = 'trial',
  /** KES 10/day subscription, deducted via M-Pesa. */
  BASIC = 'basic',
}

export interface ITenant {
  /** UUID v4 — internal surrogate key. */
  id: string;

  /**
   * Caller's MSISDN in E.164 format (e.g., +254712345678).
   * Resolved from the AT-provided `phoneNumber` field on every USSD/SMS request.
   */
  phoneNumber: string;

  /** Chosen during onboarding — e.g., "Kamau Welding Works". */
  workshopName: string;

  /** Free-text location — e.g., "Gikomba Market, Nairobi". */
  location: string;

  /**
   * 4-digit PIN used for menu authentication.
   * TODO: Replace with argon2 hash before production.
   */
  pin: string;

  status: TenantStatus;
  plan: TenantPlan;

  createdAt: Date;
  lastActiveAt: Date;

  /** Consecutive days with at least one USSD login. Drives airtime rewards. */
  dailyStreak: number;

  /** Lifetime count of outbound SMS sent through the platform. */
  totalSmsSent: number;

  /** Lifetime count of orders managed on the platform. */
  totalOrdersManaged: number;
}
