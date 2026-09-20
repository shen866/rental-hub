import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { BillSource } from '../entities/bill.entity';

/** 账单分段计数查询参数（与账单列表共用筛选维度，不含状态） */
export class BillStatusCountsQueryDto {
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

/**
 * 账单列表分段计数：全部 / 逾期 / 待收 / 待核实 / 已结清。
 * 待核实账单归属迁入流程（不计入账单列表），此处恒为 0。
 */
export class BillStatusCountsDto {
  /** 全部账单数（不含待核实） */
  all: number;

  /** 逾期账单数 */
  overdue: number;

  /** 待收账单数（UNPAID + PENDING 待抄表） */
  unpaid: number;

  /** 待核实账单数（账单列表不展示待核实账单，恒为 0） */
  unverified: number;

  /** 已结清账单数 */
  paid: number;
}
