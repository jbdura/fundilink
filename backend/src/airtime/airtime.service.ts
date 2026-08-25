import { Injectable, Logger } from '@nestjs/common';
import { ITenant } from '../common/interfaces';
import { SmsService } from '../sms/sms.service';

/**
 * Africa's Talking Airtime API integration.
 *
 * Airtime is FundiLink's gamification engine. Rewards are issued
 * automatically when a tenant crosses a production milestone, keeping
 * artisans motivated to log data consistently.
 *
 * AT API reference: https://developers.africastalking.com/docs/airtime/sending
 */

/** Describes a single reward event — logged for auditability. */
export interface AirtimeReward {
  tenantId: string;
  phoneNumber: string;
  amountKes: number;
  trigger: AirtimeTrigger;
  issuedAt: Date;
}

export enum AirtimeTrigger {
  /** Artisan has logged data for 5 consecutive days. */
  STREAK_5 = 'streak_5',
  /** Artisan has logged data for 25 consecutive days. */
  STREAK_25 = 'streak_25',
  /** Artisan has managed 10 orders on the platform. */
  ORDERS_10 = 'orders_10',
  /** Artisan has managed 50 orders on the platform. */
  ORDERS_50 = 'orders_50',
}

@Injectable()
export class AirtimeService {
  private readonly logger = new Logger(AirtimeService.name);

  private readonly apiKey = process.env.AT_API_KEY ?? '';
  private readonly username = process.env.AT_USERNAME ?? 'sandbox';
  private readonly currency = process.env.AT_CURRENCY ?? 'KES';
  private readonly apiUrl =
    'https://api.africastalking.com/version1/airtime/send';

  /** In-memory audit log. Replace with DB writes in production. */
  private readonly rewardLog: AirtimeReward[] = [];

  constructor(private readonly sms: SmsService) {}

  // ── Milestone evaluation ─────────────────────────────────────────────────

  /**
   * Evaluates a tenant against all reward thresholds.
   * Call this after every USSD login or action that updates metrics.
   *
   * Each milestone fires only once — we check the audit log to avoid
   * double-rewarding the same threshold.
   */
  async evaluateMilestones(tenant: ITenant): Promise<void> {
    const checks: Array<{ trigger: AirtimeTrigger; condition: boolean; amount: number }> = [
      {
        trigger: AirtimeTrigger.STREAK_5,
        condition: tenant.dailyStreak >= 5,
        amount: 5,
      },
      {
        trigger: AirtimeTrigger.STREAK_25,
        condition: tenant.dailyStreak >= 25,
        amount: 20,
      },
      {
        trigger: AirtimeTrigger.ORDERS_10,
        condition: tenant.totalOrdersManaged >= 10,
        amount: 10,
      },
      {
        trigger: AirtimeTrigger.ORDERS_50,
        condition: tenant.totalOrdersManaged >= 50,
        amount: 30,
      },
    ];

    for (const check of checks) {
      if (check.condition && !this.hasBeenRewarded(tenant.id, check.trigger)) {
        await this.issueReward(tenant, check.amount, check.trigger);
      }
    }
  }

  // ── Core reward dispatch ─────────────────────────────────────────────────

  /**
   * Sends airtime to a single recipient via the AT Airtime API.
   *
   * On success, logs the reward and sends an SMS notification so the
   * artisan knows they earned something — reinforcing the behaviour.
   */
  async issueReward(
    tenant: ITenant,
    amountKes: number,
    trigger: AirtimeTrigger,
  ): Promise<boolean> {
    const ok = await this.sendAirtime(tenant.phoneNumber, amountKes);

    if (ok) {
      const reward: AirtimeReward = {
        tenantId: tenant.id,
        phoneNumber: tenant.phoneNumber,
        amountKes,
        trigger,
        issuedAt: new Date(),
      };
      this.rewardLog.push(reward);

      const triggerLabel = this.triggerLabel(trigger);
      this.logger.log(
        `Airtime reward issued: KES ${amountKes} to ${tenant.phoneNumber} [${trigger}]`,
      );

      await this.sms.send(
        tenant.phoneNumber,
        `FundiLink Reward! You earned KES ${amountKes} airtime for ${triggerLabel}. ` +
          `Keep up the great work! - FundiLink`,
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

  private async sendAirtime(phoneNumber: string, amountKes: number): Promise<boolean> {
    const recipients = JSON.stringify([
      { phoneNumber, amount: `${this.currency} ${amountKes}` },
    ]);

    const body = new URLSearchParams({
      username: this.username,
      recipients,
    });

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

      const json = await res.json();
      this.logger.debug(`AT Airtime response: ${JSON.stringify(json)}`);
      return res.ok;
    } catch (err) {
      this.logger.error(`Airtime send failed: ${(err as Error).message}`);
      return false;
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private triggerLabel(trigger: AirtimeTrigger): string {
    const labels: Record<AirtimeTrigger, string> = {
      [AirtimeTrigger.STREAK_5]: 'logging data for 5 days in a row',
      [AirtimeTrigger.STREAK_25]: 'an incredible 25-day logging streak',
      [AirtimeTrigger.ORDERS_10]: 'managing 10 orders on FundiLink',
      [AirtimeTrigger.ORDERS_50]: 'managing 50 orders on FundiLink',
    };
    return labels[trigger] ?? trigger;
  }
}
