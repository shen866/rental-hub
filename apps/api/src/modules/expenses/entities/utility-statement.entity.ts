import { ApiHideProperty } from '@nestjs/swagger';
import {
  Check,
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
} from 'typeorm';
import { Expense } from './expense.entity';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';

/** 外部账单原件和账面用量，金额及所属月份由关联应付记录。 */
@Entity('utility_statements')
@Check('"usage" >= 0')
@Check("kind IN ('WATER','POWER')")
export class UtilityStatement {
  @PrimaryColumn('uuid') expenseId: string;
  @OneToOne(() => Expense)
  @JoinColumn({ name: 'expenseId' })
  expense: Expense;
  @Column('varchar') kind: string;
  /** 水量（立方米）或电量（千瓦时）。 */
  @Column('numeric', {
    precision: 14,
    scale: 3,
    transformer: decimalTransformer,
  })
  usage: number;
  @Column('varchar') filename: string;
  @ApiHideProperty() @Column('bytea', { select: false }) data: Buffer;
}
