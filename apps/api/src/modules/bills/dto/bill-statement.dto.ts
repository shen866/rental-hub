import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsEnum } from 'class-validator';
import { ApiProperty, PickType } from '@nestjs/swagger';
import { ListBillsQueryDto } from './list-bills-query.dto';
import { Bill } from '../entities/bill.entity';

export enum StatementView {
  COLLECTIBLE = 'COLLECTIBLE',
  UNPAID = 'UNPAID',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
  REFUND = 'REFUND',
  PENDING = 'PENDING',
  VOID = 'VOID',
  WRITTEN_OFF = 'WRITTEN_OFF',
}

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
  /** 按整张账单而非单项费用筛选。 */
  @IsOptional()
  @IsEnum(StatementView)
  view?: StatementView;

  /** 只选仍有未结费用的账单，并保留其已结费用明细。 */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  hasUnsettled?: boolean;

  /** 仅显示上海业务日今日到期且仍可收款的整单。 */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  dueToday?: boolean;
}

/** 一次出账的固定明细及当前收款情况。 */
export class BillStatementDto {
  id: string;
  ref: string;
  leaseId: string;
  billingMonth: string;
  issuedAt: Date;
  @ApiProperty({
    format: 'date',
    description: '交租日，按业务日历返回，不做时区转换',
  })
  dueDate: string;
  refundAmount: number;
  offsetAmount: number;
  totalAmount: number;
  paidAmount: number;
  collectibleAmount: number;
  recoverableAmount: number;
  fees: Bill[];
}

/** 仅记录已复制的时间，不保存账单文本或接收人。 */
export class StatementCopyDto {
  id: string;
  createdAt: Date;
}
