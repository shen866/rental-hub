import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
} from 'typeorm';
import { Bill } from './bill.entity';
import { BillStatement } from './bill-statement.entity';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';

/** 费用出账时确定单据和原始金额，后续核销和差额调整均保留该行。 */
@Entity('bill_statement_items')
export class BillStatementItem {
  @PrimaryColumn('uuid') billId: string;
  @OneToOne(() => Bill, (bill) => bill.issuance)
  @JoinColumn({ name: 'billId' })
  bill: Bill;
  @Column('uuid') statementId: string;
  @ManyToOne(() => BillStatement)
  @JoinColumn({ name: 'statementId' })
  statement: BillStatement;
  @Column('numeric', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  issuedAmount: number;
}
