import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum OrderStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Phone number of the customer placing the order (USSD-sourced). */
  @Column()
  customerPhone: string;

  /** Phone number of the fundi/manufacturer receiving the order. */
  @Column()
  fundiPhone: string;

  @Column()
  productName: string;

  @Column({ type: 'int' })
  quantity: number;

  /** Unit price in KES. */
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  unitPrice: number;

  /** Computed on create: quantity × unitPrice. */
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  totalAmount: number;

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PENDING })
  status: OrderStatus;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
