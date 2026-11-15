import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

export enum KeyRecordAction {
  ISSUE = 'ISSUE',
  RETURN = 'RETURN',
}

/** 每次发放或退还的数量和实际押金，原始记录不覆盖。 */
@Entity('key_records')
@Index(['leaseId', 'createdAt'])
export class KeyRecord {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') leaseId: string;
  @Column('varchar') action: KeyRecordAction;
  @Column('int') quantity: number;
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;
  @Column('varchar', { nullable: true }) method: PaymentMethod | null;
  @Column('uuid', { nullable: true }) depositId: string | null;
  @Column('uuid', { nullable: true }) billId: string | null;
  @Column('uuid', { nullable: true }) checkoutId: string | null;
  @Column('uuid', { nullable: true }) operatorId: string | null;
  @Column('varchar', { nullable: true }) note: string | null;
  @Column('timestamp', { nullable: true }) reversedAt: Date | null;
  @CreateDateColumn() createdAt: Date;
}
