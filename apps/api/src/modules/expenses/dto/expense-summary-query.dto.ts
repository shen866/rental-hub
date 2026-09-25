import { IsOptional, IsString, Matches } from 'class-validator';

/** 支出汇总查询参数 */
export class ExpenseSummaryQueryDto {
  /** 账期（YYYY-MM，缺省为当前月） */
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: '账期格式应为 YYYY-MM' })
  period?: string;
}
