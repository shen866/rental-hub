import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { Bill, BillSource } from '../entities/bill.entity';

/** 按租约分组（按房间视图）查询参数 */
export class LeaseBillGroupsQueryDto extends PaginationQueryDto {
  /** 仅看逾期分组（组内只统计逾期账单） */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  overdue?: boolean;

  /** 关键词：模糊匹配房间号或租客姓名 */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  keyword?: string;

  /** 按公寓过滤 */
  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  /** 按租约过滤 */
  @IsOptional()
  @IsUUID()
  leaseId?: string;

  /** 排除某来源的账单（如账单收款页排除退租结算单） */
  @IsOptional()
  @IsEnum(BillSource)
  excludeSource?: BillSource;
}

/** 同一租约中可选作优先收款的整单。 */
export class CollectibleStatementDto {
  id: string;
  ref: string;
  amount: number;
}

/** 租约级未结账单分组（账单「按房间」视图与一次收齐的载体） */
export class LeaseBillGroupDto {
  /** 租约 id */
  leaseId: string;

  /** 房间号 */
  roomNo: string;

  /** 公寓名 */
  apartmentName: string;

  /** 租客姓名 */
  tenantName: string | null;

  /** 组内全部未结账单（含待抄表；overdue=true 时仅逾期账单），按账期从旧到新 */
  unsettled: Bill[];

  collectibleStatements: CollectibleStatementDto[];

  /** 待抄表（PENDING）账单数，本次收款不参与 */
  pendingCount: number;

  /** 全部未结合计待收 */
  totalRemaining: number;

  /** 本次可收合计（排除待抄表） */
  collectibleRemaining: number;

  /** 组内是否含逾期账单 */
  hasOverdue: boolean;

  /** 组内最大逾期天数 */
  maxOverdueDays: number;

  /** 组内最早截止日 */
  earliestDueDate: string | null;
}
