import { Injectable, Logger } from '@nestjs/common';
import { atConfig } from '../common/config/at.config';
import { TenantService } from '../tenant/tenant.service';
import { WorkshopService } from '../workshop/workshop.service';
import { SmsService } from '../sms/sms.service';
import { AirtimeService } from '../airtime/airtime.service';
import { UssdRequestDto } from './dto/ussd-request.dto';
import { OrderStatus } from '../common/interfaces';
import { Tenant } from '../tenant/entities/tenant.entity';

/**
 * USSD state machine for FundiLink.
 *
 * ## How stateless USSD parsing works
 *
 * Africa's Talking does not maintain server-side state between requests
 * in the same session. Instead, every request carries the full input
 * history in the `text` field, joined by `*`.
 *
 * We split `text` on `*` to get an ordered `parts` array, then use
 * `parts.length` and `parts[n]` to determine exactly where in the menu
 * tree the user is — no session store required.
 *
 * ## Response format
 *
 * - `CON <text>` — keep the session open and show the next prompt.
 * - `END <text>` — close the session with a final message.
 *
 * USSD screens on feature phones are limited to ~182 chars. Every
 * response is authored to stay comfortably below that threshold.
 *
 * ## Menu tree
 *
 * New user (no account):
 *   parts[0] = workshop name → parts[1] = location →
 *   parts[2] = new PIN → parts[3] = confirm PIN → register → END
 *
 * Returning user:
 *   parts[0] = PIN → (authenticated) → parts[1] = main menu choice:
 *     1 = Log Production  (parts[2]=item, parts[3]=qty)
 *     2 = Orders          (parts[2]=sub: 1=New, 2=View, 3=Update)
 *     3 = Materials       (parts[2]=material, parts[3]=qty)
 *     4 = Promo SMS       (parts[2]=message)
 *     0 = My Account      (END, no further input)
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

  // ── Entry point ──────────────────────────────────────────────────────────

  handle(dto: UssdRequestDto): string {
    // Guard: AT sends text="" on the first request; defensive against
    // malformed or missing body fields that produce undefined.
    const text = dto.text ?? '';
    const parts = text.split('*').filter((p) => p !== '');
    const phone = dto.phoneNumber;

    this.logger.log(
      `USSD [${dto.sessionId}] ${phone} text="${dto.text}" parts=${parts.length}`,
    );

    if (this.tenants.isRegistered(phone)) {
      return this.handleReturning(phone, parts);
    }

    return this.handleOnboarding(phone, parts);
  }

  // ── Onboarding flow (new users) ──────────────────────────────────────────

  private handleOnboarding(phone: string, parts: string[]): string {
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
          const tenant = this.tenants.register({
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
        return this.end(`Invalid session. Dial ${atConfig.ussdCode} to start over.`);
    }
  }

  // ── Returning user — PIN gate then main menu ──────────────────────────────

  private handleReturning(phone: string, parts: string[]): string {
    // Step 0: no input yet — greet and ask for PIN.
    if (parts.length === 0) {
      const tenant = this.tenants.findByPhone(phone)!;
      return this.con(
        `Welcome back!\n${tenant.workshopName}\n\nEnter your PIN:`,
      );
    }

    // Step 1: first input is the PIN — validate it.
    const pin = parts[0];
    let tenant: Tenant;

    try {
      tenant = this.tenants.authenticate(phone, pin);
    } catch (err) {
      const msg = (err as Error).message ?? 'Authentication failed.';
      return this.end(`${msg}\nDial ${atConfig.ussdCode} to retry.`);
    }

    // Evaluate airtime milestones after every authenticated session.
    void this.airtime.evaluateMilestones(tenant);

    // parts.length === 1 means: PIN entered but no menu choice yet.
    if (parts.length === 1) {
      return this.showMainMenu(tenant);
    }

    // Route on the menu selection (parts[1]).
    const choice = parts[1];
    const sub = parts.slice(2);

    switch (choice) {
      case '1':
        return this.handleLogProduction(tenant, sub);
      case '2':
        return this.handleOrders(tenant, sub);
      case '3':
        return this.handleMaterials(tenant, sub);
      case '4':
        return this.handlePromoSms(tenant, sub);
      case '0':
        return this.handleAccount(tenant);
      default:
        return this.showMainMenu(tenant, 'Invalid option.');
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

  private handleLogProduction(tenant: Tenant, sub: string[]): string {
    if (sub.length === 0) {
      return this.con('Log Production\n\nEnter item name:\n(e.g. Steel gate)');
    }

    if (sub.length === 1) {
      return this.con(`Item: ${sub[0]}\n\nEnter quantity produced:`);
    }

    // sub[0] = item, sub[1] = quantity
    const item = sub[0];
    const qty = parseInt(sub[1], 10);

    if (isNaN(qty) || qty <= 0) {
      return this.end('Quantity must be a positive number.\nDial again to retry.');
    }

    this.workshop.logProduction({ tenantId: tenant.id, item, quantity: qty });
    void this.airtime.evaluateMilestones(tenant);

    return this.end(
      `Logged: ${qty}x ${item}\n` +
        `Streak: ${tenant.dailyStreak} day(s)\n` +
        `Today: ${this.workshop.getTodayProductionSummary(tenant.id)}`,
    );
  }

  // ── 2. Orders ─────────────────────────────────────────────────────────────

  private handleOrders(tenant: Tenant, sub: string[]): string {
    if (sub.length === 0) {
      return this.con(
        'Orders\n\n' +
          '1. New Order\n' +
          '2. View Orders\n' +
          '3. Update Status\n' +
          '0. Back',
      );
    }

    const orderChoice = sub[0];
    const orderSub = sub.slice(1);

    switch (orderChoice) {
      case '1':
        return this.handleNewOrder(tenant, orderSub);
      case '2':
        return this.handleViewOrders(tenant);
      case '3':
        return this.handleUpdateOrder(tenant, orderSub);
      case '0':
        return this.showMainMenu(tenant);
      default:
        return this.handleOrders(tenant, []);
    }
  }

  /** New order — collect customer phone, item, price over 3 steps. */
  private handleNewOrder(tenant: Tenant, sub: string[]): string {
    if (sub.length === 0) {
      return this.con('New Order\n\nCustomer phone:\n(e.g. 0712345678)');
    }
    if (sub.length === 1) {
      return this.con(`Customer: ${sub[0]}\n\nItem / service:`)
    }
    if (sub.length === 2) {
      return this.con(`Item: ${sub[1]}\n\nAgreed price (KES):`);
    }

    // sub[0]=phone, sub[1]=item, sub[2]=price
    const [customerPhone, item, priceStr] = sub;
    const price = parseInt(priceStr.replace(/[^0-9]/g, ''), 10);

    if (isNaN(price) || price <= 0) {
      return this.end('Price must be a number.\nDial again to retry.');
    }

    const order = this.workshop.createOrder({
      tenantId: tenant.id,
      customerPhone,
      item,
      price,
    });

    this.tenants.incrementOrdersManaged(tenant.id);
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

  /** View last 5 orders, formatted for a feature phone screen. */
  private handleViewOrders(tenant: Tenant): string {
    const orders = this.workshop.getRecentOrders(tenant.id, 5);
    if (orders.length === 0) {
      return this.end('No orders yet.\nCreate one from the Orders menu.');
    }

    const statusSymbol: Record<OrderStatus, string> = {
      [OrderStatus.PENDING]: 'Pend',
      [OrderStatus.IN_PROGRESS]: 'WIP',
      [OrderStatus.COMPLETE]: 'Done',
    };

    const lines = orders
      .map(
        (o, i) =>
          `${i + 1}. ${o.item.slice(0, 12)} [${statusSymbol[o.status]}]`,
      )
      .join('\n');

    return this.end(`Your Orders:\n${lines}`);
  }

  /**
   * Update order status — user picks order by position (1–5),
   * then picks a new status.
   */
  private handleUpdateOrder(tenant: Tenant, sub: string[]): string {
    if (sub.length === 0) {
      const orders = this.workshop.getRecentOrders(tenant.id, 5);
      if (orders.length === 0) {
        return this.end('No orders to update.');
      }
      const lines = orders
        .map((o, i) => `${i + 1}. ${o.item.slice(0, 14)}`)
        .join('\n');
      return this.con(`Select order to update:\n${lines}`);
    }

    if (sub.length === 1) {
      const pos = parseInt(sub[0], 10);
      const order = this.workshop.getOrderByPosition(tenant.id, pos);
      if (!order) return this.end('Order not found. Dial again.');
      return this.con(
        `${order.item.slice(0, 20)}\nNew status:\n1. In Progress\n2. Complete`,
      );
    }

    // sub[0]=position, sub[1]=statusChoice
    const pos = parseInt(sub[0], 10);
    const order = this.workshop.getOrderByPosition(tenant.id, pos);
    if (!order) return this.end('Order not found.');

    const statusMap: Record<string, OrderStatus> = {
      '1': OrderStatus.IN_PROGRESS,
      '2': OrderStatus.COMPLETE,
    };
    const newStatus = statusMap[sub[1]];
    if (!newStatus) return this.end('Invalid choice. Dial again.');

    this.workshop.updateOrderStatus(tenant.id, order.id, newStatus);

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

  private handleMaterials(tenant: Tenant, sub: string[]): string {
    if (sub.length === 0) {
      return this.con('Request Materials\n\nEnter material name:\n(e.g. Steel rods)');
    }
    if (sub.length === 1) {
      return this.con(`Material: ${sub[0]}\n\nEnter quantity & unit:\n(e.g. 50 kg)`);
    }

    const [material, quantity] = sub;
    this.workshop.requestMaterial({ tenantId: tenant.id, material, quantity });

    void this.sms.sendMaterialRequestAck(tenant.phoneNumber, material, quantity);

    return this.end(
      `Request sent!\n${quantity} of ${material}\nSuppliers will SMS you shortly.`,
    );
  }

  // ── 4. Promo SMS ──────────────────────────────────────────────────────────

  /**
   * Sends a bulk promotional SMS to every unique customer phone collected
   * from the tenant's order history.
   *
   * Step 0: shows the contact count before the artisan types anything, so
   *         they know exactly who they're reaching.
   * Step 1: validates the message, dispatches the send non-blocking so the
   *         USSD session closes immediately and AT doesn't time out waiting
   *         for the bulk HTTP round-trip to complete.
   */
  private handlePromoSms(tenant: Tenant, sub: string[]): string {
    const customers = this.workshop.getCustomerPhones(tenant.id);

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
        this.tenants.incrementSmsSent(tenant.id, sent);
        void this.airtime.evaluateMilestones(tenant);
      });

    return this.end(
      `Promo sent to ${customers.length} customer(s).\n` +
        `Msg: "${message.slice(0, 30)}..."`,
    );
  }

  // ── 0. My Account ─────────────────────────────────────────────────────────

  private handleAccount(tenant: Tenant): string {
    const orderCount = this.workshop.countOrders(tenant.id);
    const plan = tenant.plan.charAt(0).toUpperCase() + tenant.plan.slice(1);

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

  /** Keeps the session open — user can continue entering data. */
  private con(text: string): string {
    return `CON ${text}`;
  }

  /** Closes the session — no further input accepted. */
  private end(text: string): string {
    return `END ${text}`;
  }
}
