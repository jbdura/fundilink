import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { Order, OrderStatus } from './entities/order.entity';

@Injectable()
export class OrderService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
  ) {}

  /** Creates a new order and computes totalAmount from quantity × unitPrice. */
  async createOrder(dto: CreateOrderDto): Promise<Order> {
    const totalAmount = dto.quantity * dto.unitPrice;
    const order = this.orderRepo.create({ ...dto, totalAmount });
    return this.orderRepo.save(order);
  }

  /** Returns a single order or throws NotFoundException. */
  async getOrder(id: string): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id } });
    if (!order) throw new NotFoundException(`Order ${id} not found`);
    return order;
  }

  /** Returns all orders placed by a customer phone number, newest first. */
  async getOrdersByCustomer(customerPhone: string): Promise<Order[]> {
    return this.orderRepo.find({
      where: { customerPhone },
      order: { createdAt: 'DESC' },
    });
  }

  /** Returns all orders received by a fundi phone number, newest first. */
  async getOrdersByFundi(fundiPhone: string): Promise<Order[]> {
    return this.orderRepo.find({
      where: { fundiPhone },
      order: { createdAt: 'DESC' },
    });
  }

  /** Updates the status of an order. */
  async updateStatus(id: string, dto: UpdateOrderStatusDto): Promise<Order> {
    const order = await this.getOrder(id);
    order.status = dto.status;
    return this.orderRepo.save(order);
  }

  /** Shorthand to cancel an order. */
  async cancelOrder(id: string): Promise<Order> {
    return this.updateStatus(id, { status: OrderStatus.CANCELLED });
  }
}
