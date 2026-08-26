import { Injectable, Logger } from '@nestjs/common';
import { atConfig } from '../common/config/at.config';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';
import { AirtimeTrigger, Tenant } from 'src/generated/prisma/client';

/**
 * Africa's Talking Airtime API + gamification engine.
 *
 * Reward history is now persisted in the `AirtimeReward` table via Prisma,
 * replacing the previous in-memory array. This means rewards survive server
 * restarts and each milestone fires exactly once per tenant per lifetime.
 */

const MILESTONES: Array<{
  trigger: AirtimeTrigger;
  check: (t: Tenant) => boolean;
  amountKes: number;
}> = [
  { trigger: AirtimeTrigger.STREAK_5,  check: (t) => t.dailyStreak        >= 5,  amountKes: 5  },
  { trigger: AirtimeTrigger.STREAK_25, check: (t) => t.dailyStreak        >= 25, amountKes: 20 },
  { trigger: AirtimeTrigger.ORDERS_10, check: (t) => t.totalOrdersManaged >= 10, amountKes: 10 },
  { trigger: AirtimeTrigger.ORDERS_50, check: (t) => t.totalOrdersManaged >= 50, amountKes: 30 },
];

@Injectable()
export class AirtimeService {
  private readonly logger = new Logger(AirtimeService.name);

  constructor(
    private readonly sms: SmsService,
    private readonly prisma: PrismaService,
  ) {}

  // ── Milestone evaluation ──────────────────────────────────────────────────

  async evaluateMilestones(tenant: Tenant): Promise<void> {
    for (const m of MILESTONES) {
      if (
        m.check(tenant) &&
        !(await this.hasBeenRewarded(tenant.id, m.trigger))
      ) {
        await this.issueReward(tenant, m.amountKes, m.trigger);
      }
    }
  }

  // ── Core reward dispatch ──────────────────────────────────────────────────

  async issueReward(
    tenant: Tenant,
    amountKes: number,
    trigger: AirtimeTrigger,
  ): Promise<boolean> {
    this.logger.log(
      `[${atConfig.isSandbox ? 'SANDBOX' : 'LIVE'}] ` +
        `Airtime reward: KES ${amountKes} → ${tenant.phoneNumber} [${trigger}]`,
    );

    const ok = await this.sendAirtime(tenant.phoneNumber, amountKes);

    if (ok) {
      await this.prisma.airtimeReward.create({
        data: {
          tenantId: tenant.id,
          phoneNumber: tenant.phoneNumber,
          amountKes,
          trigger,
        },
      });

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

  // ── Audit ─────────────────────────────────────────────────────────────────

  private async hasBeenRewarded(
    tenantId: string,
    trigger: AirtimeTrigger,
  ): Promise<boolean> {
    const count = await this.prisma.airtimeReward.count({
      where: { tenantId, trigger },
    });
    return count > 0;
  }

  // ── AT API call ───────────────────────────────────────────────────────────

  private async sendAirtime(
    phoneNumber: string,
    amountKes: number,
  ): Promise<boolean> {
    const recipients = JSON.stringify([
      { phoneNumber, amount: `${atConfig.currency} ${amountKes}` },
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
        this.logger.error(`AT Airtime non-2xx (HTTP ${res.status}): ${JSON.stringify(json)}`);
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
      [AirtimeTrigger.STREAK_5]:  'logging data for 5 days straight',
      [AirtimeTrigger.STREAK_25]: 'an incredible 25-day logging streak',
      [AirtimeTrigger.ORDERS_10]: 'managing your 10th order on FundiLink',
      [AirtimeTrigger.ORDERS_50]: 'managing your 50th order on FundiLink',
    };
    return labels[trigger] ?? trigger;
  }
}
