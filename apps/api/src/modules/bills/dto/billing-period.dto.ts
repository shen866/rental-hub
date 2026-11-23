import { PickType } from '@nestjs/swagger';
import { ListBillsQueryDto } from './list-bills-query.dto';
import { Bill } from '../entities/bill.entity';

/** 按租约及交租月份派生的只读汇总，没有独立单号、状态或收款入口。 */
export class BillingPeriodDto {
  leaseId: string;
  /** 交租日所在月份（YYYY-MM），年份是账期身份的一部分。 */
  billingMonth: string;
  totalAmount: number;
  paidAmount: number;
  collectibleAmount: number;
  pendingCount: number;
  bills: Bill[];
}

/** 汇总只按房间、租约及交租月份筛选，不赋予汇总独立收款状态。 */
export class BillingPeriodQueryDto extends PickType(ListBillsQueryDto, [
  'page',
  'pageSize',
  'keyword',
  'apartmentId',
  'leaseId',
  'billingMonth',
  'excludeSource',
] as const) {}
