import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 预订保留登记时的房间名称，历史记录可缺少房间和入住时间。 */
@Entity('bookings')
export class Booking {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiHideProperty()
  @Column({ type: 'uuid', nullable: true, select: false, update: false })
  sourceVisitId?: string | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'varchar', length: 100, nullable: true })
  contactName: string | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'varchar', length: 40, nullable: true })
  phone: string | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'text', nullable: true })
  note: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'uuid', nullable: true })
  roomId: string | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'text', nullable: true })
  roomLabel: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  @Column({ type: 'date', nullable: true })
  checkInDate: string | null;

  /** 预订时实收的定金，历史意向记录为空。 */
  @ApiProperty({ type: Number, nullable: true })
  @Column('numeric', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  depositAmount: number | null;

  @ApiProperty({ enum: PaymentMethod, nullable: true })
  @Column({
    type: 'enum',
    enum: PaymentMethod,
    enumName: 'payments_method_enum',
    nullable: true,
  })
  depositMethod: PaymentMethod | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  depositPaidAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'uuid', nullable: true })
  recordedById: string | null;

  /** 定金签约后对应的唯一租约收款流水。 */
  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'uuid', nullable: true, unique: true })
  paymentId: string | null;

  @Column({ type: 'boolean', default: false }) withoutDeposit?: boolean;
  @Column({ type: 'integer', default: 1 })
  revision: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  refundedAt?: Date | null;

  @Column({ type: 'uuid', nullable: true, select: false })
  refundedById?: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
