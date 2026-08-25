import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Tenant } from './entities/tenant.entity';
import { TenantRepository } from './tenant.repository';
import {
  ITenant,
  TenantStatus,
} from '../common/interfaces/tenant.interface';

export interface RegisterTenantDto {
  phoneNumber: string;
  workshopName: string;
  location: string;
  pin: string;
}

/**
 * Orchestrates all tenant lifecycle operations.
 *
 * Consumed by:
 * - `UssdService`   — onboarding, auth, main-menu dispatch.
 * - `SmsService`    — resolving the tenant for inbound SMS.
 * - `AirtimeService`— looking up a tenant to issue a reward.
 */
@Injectable()
export class TenantService {
  private readonly logger = new Logger(TenantService.name);

  constructor(private readonly repo: TenantRepository) {}

  // ── Registration ────────────────────────────────────────────────────────

  /**
   * Provisions a new workshop.
   *
   * Called at the end of the USSD onboarding flow once the user
   * confirms their PIN. Throws `ConflictException` if the phone
   * number already has an account.
   */
  register(dto: RegisterTenantDto): Tenant {
    const normalized = this.normalizePhone(dto.phoneNumber);

    if (this.repo.existsByPhone(normalized)) {
      throw new ConflictException(
        `A workshop is already registered for ${normalized}.`,
      );
    }

    const tenant = new Tenant({ ...dto, phoneNumber: normalized });
    this.repo.save(tenant);

    this.logger.log(
      `New tenant registered: ${tenant.workshopName} (${tenant.phoneNumber})`,
    );

    return tenant;
  }

  // ── Lookup ───────────────────────────────────────────────────────────────

  findByPhone(phoneNumber: string): Tenant | undefined {
    return this.repo.findByPhone(this.normalizePhone(phoneNumber));
  }

  findByPhoneOrFail(phoneNumber: string): Tenant {
    const tenant = this.findByPhone(phoneNumber);
    if (!tenant) {
      throw new NotFoundException(
        `No workshop found for ${phoneNumber}. Dial *384*99# to register.`,
      );
    }
    return tenant;
  }

  findById(id: string): Tenant | undefined {
    return this.repo.findById(id);
  }

  findByIdOrFail(id: string): Tenant {
    const tenant = this.repo.findById(id);
    if (!tenant) {
      throw new NotFoundException(`Tenant ${id} not found.`);
    }
    return tenant;
  }

  isRegistered(phoneNumber: string): boolean {
    return this.repo.existsByPhone(this.normalizePhone(phoneNumber));
  }

  // ── Authentication ───────────────────────────────────────────────────────

  /**
   * Validates a PIN for a given phone number.
   *
   * TODO: Replace plain comparison with `bcrypt.compare()` before
   * production deployment.
   */
  authenticate(phoneNumber: string, pin: string): Tenant {
    const tenant = this.findByPhoneOrFail(phoneNumber);

    if (tenant.status === TenantStatus.SUSPENDED) {
      throw new UnauthorizedException(
        'This workshop account is suspended. Contact support.',
      );
    }

    if (tenant.pin !== pin) {
      throw new UnauthorizedException('Incorrect PIN. Try again.');
    }

    this.touchLastActive(tenant);
    return tenant;
  }

  // ── Mutations ────────────────────────────────────────────────────────────

  touchLastActive(tenant: Tenant): Tenant {
    const previous = tenant.lastActiveAt;
    tenant.lastActiveAt = new Date();

    // Increment streak if the last activity was yesterday.
    if (this.isYesterday(previous)) {
      tenant.dailyStreak += 1;
      this.logger.debug(
        `Streak +1 for ${tenant.phoneNumber} → ${tenant.dailyStreak}`,
      );
    } else if (!this.isToday(previous)) {
      // Gap > 1 day — reset the streak.
      tenant.dailyStreak = 1;
    }

    return this.repo.update(tenant);
  }

  incrementSmsSent(tenantId: string, count = 1): Tenant {
    const tenant = this.findByIdOrFail(tenantId);
    tenant.totalSmsSent += count;
    return this.repo.update(tenant);
  }

  incrementOrdersManaged(tenantId: string, count = 1): Tenant {
    const tenant = this.findByIdOrFail(tenantId);
    tenant.totalOrdersManaged += count;
    return this.repo.update(tenant);
  }

  suspend(tenantId: string): Tenant {
    const tenant = this.findByIdOrFail(tenantId);
    tenant.status = TenantStatus.SUSPENDED;
    this.logger.warn(`Tenant ${tenantId} suspended.`);
    return this.repo.update(tenant);
  }

  reactivate(tenantId: string): Tenant {
    const tenant = this.findByIdOrFail(tenantId);
    tenant.status = TenantStatus.ACTIVE;
    this.logger.log(`Tenant ${tenantId} reactivated.`);
    return this.repo.update(tenant);
  }

  // ── Reporting ─────────────────────────────────────────────────────────────

  summary(): { total: number; active: number; suspended: number } {
    const all = this.repo.findAll();
    return {
      total: all.length,
      active: all.filter((t) => t.status === TenantStatus.ACTIVE).length,
      suspended: all.filter((t) => t.status === TenantStatus.SUSPENDED).length,
    };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  private normalizePhone(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('254')) return `+${digits}`;
    if (digits.startsWith('0')) return `+254${digits.slice(1)}`;
    return `+${digits}`;
  }

  private isToday(date: Date): boolean {
    const now = new Date();
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  }

  private isYesterday(date: Date): boolean {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return (
      date.getFullYear() === yesterday.getFullYear() &&
      date.getMonth() === yesterday.getMonth() &&
      date.getDate() === yesterday.getDate()
    );
  }
}
