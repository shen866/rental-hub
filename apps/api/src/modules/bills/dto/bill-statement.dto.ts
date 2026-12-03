import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PickType } from '@nestjs/swagger';
import { ListBillsQueryDto } from './list-bills-query.dto';
import { Bill } from '../entities/bill.entity';

/** 按租约、交租月份和未结状态查询整张账单。 */
export class BillStatementQueryDto extends PickType(ListBillsQueryDto, [
  'page',
  'pageSize',
  'keyword',
  'apartmentId',
  'leaseId',
  'billingMonth',
  'excludeSource',
] as const) {
  /** 只选仍有未结费用的账单，并保留其已结费用明细。 */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  hasUnsettled?: boolean;
}

/** 一次出账的固定明细及当前收款情况。 */
export class BillStatementDto {
  id: string;
  ref: string;
  leaseId: string;
  billingMonth: string;
  issuedAt: Date;
  dueDate: Date;
  refundAmount: number;
  offsetAmount: number;
  totalAmount: number;
  paidAmount: number;
  collectibleAmount: number;
  fees: Bill[];
}
