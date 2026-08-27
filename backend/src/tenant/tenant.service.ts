import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Tenant, TenantStatus } from 'src/generated/prisma/client';
import { TenantRepository } from './tenant.repository';
import { normalizePhone } from '../common/utils/phone.util';

export interface RegisterTenantDto {
  phoneNumber: string;
  workshopName: string;
  location: string;
  pin: string;
}

/**
 * Orchestrates all tenant lifecycle operations.
 *
 * Every method is async because the underlying repository now performs
 * I/O against PostgreSQL via Prisma. Callers must `await` all results.
 */
@Injectable()
export class TenantService {
  private readonly logger = new Logger(TenantService.name);

  constructor(private readonly repo: TenantRepository) {}

  // ── Registration ─────────────────────────────────────────────────────────

  async register(dto: RegisterTenantDto): Promise<Tenant> {
    const phone = normalizePhone(dto.phoneNumber);

    if (await this.repo.existsByPhone(phone)) {
      throw new ConflictException(
        `A workshop is already registered for ${phone}.`,
      );
    }

    const tenant = await this.repo.save({
      phoneNumber: phone,
      workshopName: dto.workshopName.trim(),
      location: dto.location.trim(),
      pin: dto.pin,
    });

    this.logger.log(
      `New tenant registered: ${tenant.workshopName} (${tenant.phoneNumber})`,
    );

    return tenant;
  }

  // ── Lookup ───────────────────────────────────────────────────────────────

  async findByPhone(phoneNumber: string): Promise<Tenant | null> {
    return this.repo.findByPhone(normalizePhone(phoneNumber));
  }

  async findByPhoneOrFail(phoneNumber: string): Promise<Tenant> {
    const tenant = await this.findByPhone(phoneNumber);
    if (!tenant) {
      throw new NotFoundException(
        `No workshop found for ${phoneNumber}. Dial to register.`,
      );
    }
    return tenant;
  }

  async findById(id: string): Promise<Tenant | null> {
    return this.repo.findById(id);
  }

  async isRegistered(phoneNumber: string): Promise<boolean> {
    return this.repo.existsByPhone(normalizePhone(phoneNumber));
  }

  // ── Authentication ───────────────────────────────────────────────────────

  /**
   * Validates the PIN for a given phone number and updates the streak.
   * Returns the refreshed tenant record on success.
   *
   * TODO: Replace plain-text PIN comparison with `argon2.verify()` before
   * production — `argon2` is already in `package.json`.
   */
  async authenticate(phoneNumber: string, pin: string): Promise<Tenant> {
    const tenant = await this.findByPhoneOrFail(phoneNumber);

    if (tenant.status === TenantStatus.SUSPENDED) {
      throw new UnauthorizedException(
        'This workshop account is suspended. Contact support.',
      );
    }

    if (tenant.pin !== pin) {
      throw new UnauthorizedException('Incorrect PIN. Try again.');
    }

    return this.touchLastActive(tenant);
  }

  // ── Mutations ─────────────────────────────────────────────────────────────

  async touchLastActive(tenant: Tenant): Promise<Tenant> {
    const prev = tenant.lastActiveAt;
    const now = new Date();

    let newStreak = tenant.dailyStreak;
    if (this.isYesterday(prev)) {
      newStreak += 1;
      this.logger.debug(
        `Streak +1 for ${tenant.phoneNumber} → ${newStreak}`,
      );
    } else if (!this.isToday(prev)) {
      newStreak = 1;
    }

    return this.repo.update(tenant.id, {
      lastActiveAt: now,
      dailyStreak: newStreak,
    });
  }

  async incrementSmsSent(tenantId: string, count = 1): Promise<Tenant> {
    return this.repo.update(tenantId, {
      totalSmsSent: { increment: count },
    });
  }

  async incrementOrdersManaged(tenantId: string, count = 1): Promise<Tenant> {
    return this.repo.update(tenantId, {
      totalOrdersManaged: { increment: count },
    });
  }

  async suspend(tenantId: string): Promise<Tenant> {
    this.logger.warn(`Tenant ${tenantId} suspended.`);
    return this.repo.update(tenantId, { status: TenantStatus.SUSPENDED });
  }

  async reactivate(tenantId: string): Promise<Tenant> {
    this.logger.log(`Tenant ${tenantId} reactivated.`);
    return this.repo.update(tenantId, { status: TenantStatus.ACTIVE });
  }

  // ── Reporting ─────────────────────────────────────────────────────────────

  async summary(): Promise<{ total: number; active: number; suspended: number }> {
    const [total, active, suspended] = await Promise.all([
      this.repo.count(),
      this.repo.countByStatus(TenantStatus.ACTIVE),
      this.repo.countByStatus(TenantStatus.SUSPENDED),
    ]);
    return { total, active, suspended };
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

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
