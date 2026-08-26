import { Injectable, Logger } from '@nestjs/common';
import { atConfig } from '../common/config/at.config';
import { ITenant } from '../common/interfaces';
import { SmsService } from '../sms/sms.service';

/**
 * Africa's Talking Airtime API integration.
 *
 * Airtime is FundiLink's gamification engine. Rewards are dispatched
 * automatically when a tenant crosses a production milestone, keeping
 * artisans motivated to log data consistently.
 *
 * ## Sandbox vs Live
 *
 * In sandbox mode, AT simulates a successful airtime delivery without
 * loading real airtime. Use the AT sandbox dashboard to verify payloads.
 *
 * ## Airtime recipient format (confirmed from AT docs)
 *
 * Body field `recipients` must be a JSON-encoded array where each entry is:
 *   `{ "phoneNumber": "+254711XXXYYY", "amount": "KES 10" }`
 *
 * The `amount` string is `"<CurrencyCode> <Value>"` (e.g., `"KES 5"`).
 * AT minimum in Kenya is KES 5; maximum per transaction is KES 10,000.
 *
 * AT Airtime API reference:
 * https://developers.africastalking.com/docs/airtime/sending
 */

export interface AirtimeReward {
  tenantId: string;
  phoneNumber: string;
  amountKes: number;
  trigger: AirtimeTrigger;
  issuedAt: Date;
}

export enum AirtimeTrigger {
  /** Artisan logged data for 5 consecutive days. */
  STREAK_5 = 'streak_5',
  /** Artisan logged data for 25 consecutive days. */
  STREAK_25 = 'streak_25',
  /** Artisan managed 10 orders on the platform. */
  ORDERS_10 = 'orders_10',
  /** Artisan managed 50 orders on the platform. */
  ORDERS_50 = 'orders_50',
}

/** Milestone definitions: what triggers a reward and how much it is. */
const MILESTONES: Array<{
  trigger: AirtimeTrigger;
  check: (t: ITenant) => boolean;
  amountKes: number;
}> = [
  {
    trigger: AirtimeTrigger.STREAK_5,
    check: (t) => t.dailyStreak >= 5,
    amountKes: 5,
  },
  {
    trigger: AirtimeTrigger.STREAK_25,
    check: (t) => t.dailyStreak >= 25,
    amountKes: 20,
  },
  {
    trigger: AirtimeTrigger.ORDERS_10,
    check: (t) => t.totalOrdersManaged >= 10,
    amountKes: 10,
  },
  {
    trigger: AirtimeTrigger.ORDERS_50,
    check: (t) => t.totalOrdersManaged >= 50,
    amountKes: 30,
  },
];

@Injectable()
export class AirtimeService {
  private readonly logger = new Logger(AirtimeService.name);

  /** In-memory audit log. Replace with DB writes before production. */
  private readonly rewardLog: AirtimeReward[] = [];

  constructor(private readonly sms: SmsService) {}

  // ── Milestone evaluation ─────────────────────────────────────────────────

  /**
   * Checks a tenant against all reward milestones and issues airtime for
   * any newly crossed threshold. Each milestone fires only once per tenant
   * — the audit log prevents double-rewarding.
   *
   * Called after every authenticated USSD action that mutates tenant metrics.
   */
  async evaluateMilestones(tenant: ITenant): Promise<void> {
    for (const m of MILESTONES) {
      if (m.check(tenant) && !this.hasBeenRewarded(tenant.id, m.trigger)) {
        await this.issueReward(tenant, m.amountKes, m.trigger);
      }
    }
  }

  // ── Core reward dispatch ─────────────────────────────────────────────────

  /**
   * Issues an airtime reward via the AT API and notifies the artisan via SMS.
   *
   * Returns `true` when AT accepts the request. On failure the error is
   * logged and `false` is returned — rewards are best-effort and should
   * not block the main USSD flow.
   */
  async issueReward(
    tenant: ITenant,
    amountKes: number,
    trigger: AirtimeTrigger,
  ): Promise<boolean> {
    this.logger.log(
      `[${atConfig.isSandbox ? 'SANDBOX' : 'LIVE'}] ` +
        `Airtime reward: KES ${amountKes} → ${tenant.phoneNumber} [${trigger}]`,
    );

    const ok = await this.sendAirtime(tenant.phoneNumber, amountKes);

    if (ok) {
      this.rewardLog.push({
        tenantId: tenant.id,
        phoneNumber: tenant.phoneNumber,
        amountKes,
        trigger,
        issuedAt: new Date(),
      });

      // Notify the artisan so they know they earned something.
      await this.sms.send(
        tenant.phoneNumber,
        `FundiLink Reward! You earned KES ${amountKes} airtime for ` +
          `${this.triggerLabel(trigger)}. Keep it up! - FundiLink`,
      );
    } else {
      this.logger.warn(
        `Airtime reward FAILED for ${tenant.phoneNumber} [${trigger}] — will not retry.`,
      );
    }

    return ok;
  }

  // ── Audit ────────────────────────────────────────────────────────────────

  getRewardHistory(tenantId: string): AirtimeReward[] {
    return this.rewardLog.filter((r) => r.tenantId === tenantId);
  }

  private hasBeenRewarded(tenantId: string, trigger: AirtimeTrigger): boolean {
    return this.rewardLog.some(
      (r) => r.tenantId === tenantId && r.trigger === trigger,
    );
  }

  // ── AT API call ───────────────────────────────────────────────────────────

  /**
   * POSTs to the AT Airtime endpoint.
   *
   * Body params:
   *   username   — AT application username
   *   recipients — JSON array: [{ phoneNumber, amount: "KES X" }]
   *
   * Header: `apiKey` (not `Authorization`).
   */
  private async sendAirtime(
    phoneNumber: string,
    amountKes: number,
  ): Promise<boolean> {
    const recipients = JSON.stringify([
      {
        phoneNumber,
        amount: `${atConfig.currency} ${amountKes}`,
      },
    ]);

    const body = new URLSearchParams({
      username: atConfig.username,
      recipients,
    });

    try {
      const res = await fetch(atConfig.airtimeUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          apiKey: atConfig.apiKey,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      });

      // Same defensive pattern as SmsService: read as text first so that
      // plain-text AT error messages don't throw a SyntaxError.
      const raw = await res.text();

      let json: unknown = null;
      try {
        json = JSON.parse(raw);
      } catch {
        this.logger.error(
          `AT Airtime rejected (HTTP ${res.status}): ${raw.trim()}\n` +
            `→ Check AT_API_KEY and AT_USERNAME in your .env file.`,
        );
        return false;
      }

      if (!res.ok) {
        this.logger.error(
          `AT Airtime non-2xx (HTTP ${res.status}): ${JSON.stringify(json)}`,
        );
        return false;
      }

      this.logger.debug(`AT Airtime response: ${JSON.stringify(json)}`);
      return true;
    } catch (err) {
      this.logger.error(`Airtime fetch failed: ${(err as Error).message}`);
      return false;
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private triggerLabel(trigger: AirtimeTrigger): string {
    const labels: Record<AirtimeTrigger, string> = {
      [AirtimeTrigger.STREAK_5]: 'logging data for 5 days straight',
      [AirtimeTrigger.STREAK_25]: 'an incredible 25-day logging streak',
      [AirtimeTrigger.ORDERS_10]: 'managing your 10th order on FundiLink',
      [AirtimeTrigger.ORDERS_50]: 'managing your 50th order on FundiLink',
    };
    return labels[trigger] ?? trigger;
  }
}
