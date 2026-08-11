import { IsEnum, IsOptional } from 'class-validator';
import { BillStatus } from '../entities/bill.entity';

/** 账单列表查询参数 */
export class ListBillsQueryDto {
  @IsOptional()
  @IsEnum(BillStatus)
  status?: BillStatus;
}
