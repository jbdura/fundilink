import {
  ITenant,
  TenantPlan,
  TenantStatus,
} from '../../common/interfaces/tenant.interface';

/**
 * Concrete implementation of `ITenant`.
 *
 * Constructed once per registration and mutated in-place by
 * `TenantRepository`. When a persistent database is added, swap
 * the repository layer — this class stays the same.
 */
export class Tenant implements ITenant {
  readonly id: string;
  readonly phoneNumber: string;
  workshopName: string;
  location: string;
  pin: string;
  status: TenantStatus;
  plan: TenantPlan;
  readonly createdAt: Date;
  lastActiveAt: Date;
  dailyStreak: number;
  totalSmsSent: number;
  totalOrdersManaged: number;

  constructor(params: {
    phoneNumber: string;
    workshopName: string;
    location: string;
    pin: string;
  }) {
    this.id = crypto.randomUUID();
    this.phoneNumber = this.normalizePhone(params.phoneNumber);
    this.workshopName = params.workshopName.trim();
    this.location = params.location.trim();
    this.pin = params.pin;
    this.status = TenantStatus.ACTIVE;
    this.plan = TenantPlan.TRIAL;
    this.createdAt = new Date();
    this.lastActiveAt = new Date();
    this.dailyStreak = 0;
    this.totalSmsSent = 0;
    this.totalOrdersManaged = 0;
  }

  /**
   * Normalises an AT-provided phone string to E.164.
   * AT may send "0712345678" (local) or "+254712345678" (E.164).
   * We always store E.164 so lookups are consistent.
   */
  private normalizePhone(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('254')) return `+${digits}`;
    if (digits.startsWith('0')) return `+254${digits.slice(1)}`;
    return `+${digits}`;
  }
}
