import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';

/** 支出汇总查询参数 */
export class ExpenseSummaryQueryDto {
  /** 账期（YYYY-MM，缺省为当前月） */
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: '账期格式应为 YYYY-MM' })
  period?: string;

  /** 可选公寓范围；合同应付按合同归属公寓统计 */
  @IsOptional()
  @IsUUID()
  apartmentId?: string;
}
