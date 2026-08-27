import { Injectable, Logger } from '@nestjs/common';
import { OrderStatus, Tenant } from 'src/generated/prisma/client';
import { atConfig } from '../common/config/at.config';
import { TenantService } from '../tenant/tenant.service';
import { WorkshopService } from '../workshop/workshop.service';
import { SmsService } from '../sms/sms.service';
import { AirtimeService } from '../airtime/airtime.service';
import { UssdRequestDto } from './dto/ussd-request.dto';

/**
 * USSD state machine for FundiLink — now fully async.
 *
 * Every handler is `async` because the underlying repositories perform
 * I/O against PostgreSQL. All service calls are `await`-ed so errors
 * surface correctly and the USSD controller can catch them.
 *
 * The stateless text-parsing approach is unchanged: `text` is split on
 * `*` to derive `parts`, and `parts.length` determines the menu position.
 */
@Injectable()
export class UssdService {
  private readonly logger = new Logger(UssdService.name);

  constructor(
    private readonly tenants: TenantService,
    private readonly workshop: WorkshopService,
    private readonly sms: SmsService,
    private readonly airtime: AirtimeService,
  ) {}

  // ── Entry point ───────────────────────────────────────────────────────────

  async handle(dto: UssdRequestDto): Promise<string> {
    const text = dto.text ?? '';
    const parts = text.split('*').filter((p) => p !== '');
    const phone = dto.phoneNumber;

    this.logger.log(
      `USSD [${dto.sessionId}] ${phone} text="${dto.text}" parts=${parts.length}`,
    );

    const registered = await this.tenants.isRegistered(phone);
    if (registered) {
      return this.handleReturning(phone, parts);
    }
    return this.handleOnboarding(phone, parts);
  }

  // ── Onboarding flow ───────────────────────────────────────────────────────

  private async handleOnboarding(
    phone: string,
    parts: string[],
  ): Promise<string> {
    switch (parts.length) {
      case 0:
        return this.con(
          'Welcome to FundiLink!\n' +
            'Manage your workshop via phone.\n\n' +
            'Enter your workshop name:',
        );
      case 1:
        return this.con(
          `Workshop: ${parts[0]}\n\nEnter your location:\n(e.g. Gikomba, Nairobi)`,
        );
      case 2:
        return this.con('Create a 4-digit PIN:');
      case 3:
        return this.con('Confirm your PIN:');
      case 4: {
        const [name, location, pin, confirmPin] = parts;
        if (!/^\d{4}$/.test(pin)) {
          return this.end('PIN must be exactly 4 digits.\nDial again to retry.');
        }
        if (pin !== confirmPin) {
          return this.end('PINs do not match.\nDial again to start over.');
        }
        try {
          const tenant = await this.tenants.register({
            phoneNumber: phone,
            workshopName: name,
            location,
            pin,
          });
          void this.sms.sendWelcome(phone, tenant.workshopName);
          return this.end(
            `${tenant.workshopName} registered!\n` +
              `An SMS confirmation has been sent.\n` +
              `Welcome to FundiLink.`,
          );
        } catch {
          return this.end('Registration failed. Dial again to retry.');
        }
      }
      default:
        return this.end(
          `Invalid session. Dial ${atConfig.ussdCode} to start over.`,
        );
    }
  }

  // ── Returning user — PIN gate + main menu ─────────────────────────────────

  private async handleReturning(
    phone: string,
    parts: string[],
  ): Promise<string> {
    if (parts.length === 0) {
      const tenant = await this.tenants.findByPhone(phone);
      return this.con(
        `Welcome back!\n${tenant!.workshopName}\n\nEnter your PIN:`,
      );
    }

    const pin = parts[0];
    let tenant: Tenant;

    try {
      tenant = await this.tenants.authenticate(phone, pin);
    } catch (err) {
      const msg = (err as Error).message ?? 'Authentication failed.';
      return this.end(`${msg}\nDial ${atConfig.ussdCode} to retry.`);
    }

    void this.airtime.evaluateMilestones(tenant);

    if (parts.length === 1) {
      return this.showMainMenu(tenant);
    }

    const choice = parts[1];
    const sub = parts.slice(2);

    switch (choice) {
      case '1': return this.handleLogProduction(tenant, sub);
      case '2': return this.handleOrders(tenant, sub);
      case '3': return this.handleMaterials(tenant, sub);
      case '4': return this.handlePromoSms(tenant, sub);
      case '0': return this.handleAccount(tenant);
      default:  return this.showMainMenu(tenant, 'Invalid option.');
    }
  }

  // ── Main menu ─────────────────────────────────────────────────────────────

  private showMainMenu(tenant: Tenant, prefix = ''): string {
    const header = prefix ? `${prefix}\n\n` : '';
    return this.con(
      `${header}FundiLink - ${tenant.workshopName}\n` +
        '1. Log Production\n' +
        '2. Orders\n' +
        '3. Request Materials\n' +
        '4. Send Promo SMS\n' +
        '0. My Account',
    );
  }

  // ── 1. Log Production ─────────────────────────────────────────────────────

  private async handleLogProduction(
    tenant: Tenant,
    sub: string[],
  ): Promise<string> {
    if (sub.length === 0) {
      return this.con('Log Production\n\nEnter item name:\n(e.g. Steel gate)');
    }
    if (sub.length === 1) {
      return this.con(`Item: ${sub[0]}\n\nEnter quantity produced:`);
    }

    const item = sub[0];
    const qty = parseInt(sub[1], 10);

    if (isNaN(qty) || qty <= 0) {
      return this.end('Quantity must be a positive number.\nDial again.');
    }

    await this.workshop.logProduction({ tenantId: tenant.id, item, quantity: qty });
    void this.airtime.evaluateMilestones(tenant);

    const summary = await this.workshop.getTodayProductionSummary(tenant.id);
    return this.end(
      `Logged: ${qty}x ${item}\nStreak: ${tenant.dailyStreak} day(s)\nToday: ${summary}`,
    );
  }

  // ── 2. Orders ─────────────────────────────────────────────────────────────

  private async handleOrders(tenant: Tenant, sub: string[]): Promise<string> {
    if (sub.length === 0) {
      return this.con(
        'Orders\n\n1. New Order\n2. View Orders\n3. Update Status\n0. Back',
      );
    }

    const choice = sub[0];
    const next = sub.slice(1);

    switch (choice) {
      case '1': return this.handleNewOrder(tenant, next);
      case '2': return this.handleViewOrders(tenant);
      case '3': return this.handleUpdateOrder(tenant, next);
      case '0': return this.showMainMenu(tenant);
      default:  return this.handleOrders(tenant, []);
    }
  }

  private async handleNewOrder(tenant: Tenant, sub: string[]): Promise<string> {
    if (sub.length === 0) return this.con('New Order\n\nCustomer phone:\n(e.g. 0712345678)');
    if (sub.length === 1) return this.con(`Customer: ${sub[0]}\n\nItem / service:`);
    if (sub.length === 2) return this.con(`Item: ${sub[1]}\n\nAgreed price (KES):`);

    const [customerPhone, item, priceStr] = sub;
    const price = parseInt(priceStr.replace(/\D/g, ''), 10);

    if (isNaN(price) || price <= 0) {
      return this.end('Price must be a number.\nDial again to retry.');
    }

    const order = await this.workshop.createOrder({
      tenantId: tenant.id,
      customerPhone,
      item,
      price,
    });

    await this.tenants.incrementOrdersManaged(tenant.id);
    void this.airtime.evaluateMilestones(tenant);

    void this.sms.sendOrderConfirmation({
      customerPhone: order.customerPhone,
      workshopName: tenant.workshopName,
      item: order.item,
      price: order.price,
      orderId: order.id,
    });

    const shortId = order.id.slice(0, 8).toUpperCase();
    return this.end(
      `Order created!\nRef: ${shortId}\nItem: ${item}\nKES ${price.toLocaleString()}\nSMS sent to customer.`,
    );
  }

  private async handleViewOrders(tenant: Tenant): Promise<string> {
    const orders = await this.workshop.getRecentOrders(tenant.id, 5);
    if (orders.length === 0) {
      return this.end('No orders yet.\nCreate one from the Orders menu.');
    }

    const statusLabel: Record<OrderStatus, string> = {
      [OrderStatus.PENDING]:     'Pend',
      [OrderStatus.IN_PROGRESS]: 'WIP',
      [OrderStatus.COMPLETE]:    'Done',
    };

    const lines = orders
      .map((o, i) => `${i + 1}. ${o.item.slice(0, 12)} [${statusLabel[o.status]}]`)
      .join('\n');

    return this.end(`Your Orders:\n${lines}`);
  }

  private async handleUpdateOrder(
    tenant: Tenant,
    sub: string[],
  ): Promise<string> {
    if (sub.length === 0) {
      const orders = await this.workshop.getRecentOrders(tenant.id, 5);
      if (orders.length === 0) return this.end('No orders to update.');
      const lines = orders
        .map((o, i) => `${i + 1}. ${o.item.slice(0, 14)}`)
        .join('\n');
      return this.con(`Select order to update:\n${lines}`);
    }

    if (sub.length === 1) {
      const pos = parseInt(sub[0], 10);
      const order = await this.workshop.getOrderByPosition(tenant.id, pos);
      if (!order) return this.end('Order not found. Dial again.');
      return this.con(
        `${order.item.slice(0, 20)}\nNew status:\n1. In Progress\n2. Complete`,
      );
    }

    const pos = parseInt(sub[0], 10);
    const order = await this.workshop.getOrderByPosition(tenant.id, pos);
    if (!order) return this.end('Order not found.');

    const statusMap: Record<string, OrderStatus> = {
      '1': OrderStatus.IN_PROGRESS,
      '2': OrderStatus.COMPLETE,
    };
    const newStatus = statusMap[sub[1]];
    if (!newStatus) return this.end('Invalid choice. Dial again.');

    await this.workshop.updateOrderStatus(order.id, newStatus);

    if (newStatus === OrderStatus.COMPLETE) {
      void this.sms.sendOrderReady({
        customerPhone: order.customerPhone,
        workshopName: tenant.workshopName,
        item: order.item,
      });
      return this.end(`${order.item} marked Complete.\nCustomer notified via SMS.`);
    }

    return this.end(`${order.item} marked In Progress.`);
  }

  // ── 3. Request Materials ──────────────────────────────────────────────────

  private async handleMaterials(tenant: Tenant, sub: string[]): Promise<string> {
    if (sub.length === 0) {
      return this.con('Request Materials\n\nEnter material name:\n(e.g. Steel rods)');
    }
    if (sub.length === 1) {
      return this.con(`Material: ${sub[0]}\n\nEnter quantity & unit:\n(e.g. 50 kg)`);
    }

    const [material, quantity] = sub;
    await this.workshop.requestMaterial({ tenantId: tenant.id, material, quantity });
    void this.sms.sendMaterialRequestAck(tenant.phoneNumber, material, quantity);

    return this.end(
      `Request sent!\n${quantity} of ${material}\nSuppliers will SMS you shortly.`,
    );
  }

  // ── 4. Promo SMS ──────────────────────────────────────────────────────────

  private async handlePromoSms(tenant: Tenant, sub: string[]): Promise<string> {
    const customers = await this.workshop.getCustomerPhones(tenant.id);

    if (sub.length === 0) {
      if (customers.length === 0) {
        return this.end(
          'No customers yet.\nCreate orders first to build your list.',
        );
      }
      return this.con(
        `Send Promo SMS\n${customers.length} contact(s) on your list.\n\nType your message:`,
      );
    }

    const message = sub[0];
    if (message.length < 5) {
      return this.end('Message too short. Dial again.');
    }

    void this.sms
      .sendPromo(customers, message, tenant.workshopName)
      .then((sent) => {
        void this.tenants.incrementSmsSent(tenant.id, sent);
        void this.airtime.evaluateMilestones(tenant);
      });

    return this.end(
      `Promo sent to ${customers.length} customer(s).\n` +
        `Msg: "${message.slice(0, 30)}..."`,
    );
  }

  // ── 0. My Account ─────────────────────────────────────────────────────────

  private async handleAccount(tenant: Tenant): Promise<string> {
    const orderCount = await this.workshop.countOrders(tenant.id);
    const plan = tenant.plan.charAt(0).toUpperCase() + tenant.plan.slice(1).toLowerCase();

    return this.end(
      `${tenant.workshopName}\n` +
        `Location: ${tenant.location}\n` +
        `Plan: ${plan}\n` +
        `Streak: ${tenant.dailyStreak} day(s)\n` +
        `Orders: ${orderCount}\n` +
        `SMS sent: ${tenant.totalSmsSent}`,
    );
  }

  // ── Response helpers ──────────────────────────────────────────────────────

  private con(text: string): string {
    return `CON ${text}`;
  }

  private end(text: string): string {
    return `END ${text}`;
  }
}
