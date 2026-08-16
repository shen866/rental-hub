import { IsDateString, IsOptional, IsUUID } from 'class-validator';

/** 生成应付请求（不填 masterLeaseId 则为组织内所有生效拿房合同生成） */
export class GenerateExpensesDto {
  @IsOptional()
  @IsUUID()
  masterLeaseId?: string;

  @IsOptional()
  @IsDateString()
  today?: string;
}
