import { IsDateString, IsOptional, IsUUID } from 'class-validator';

/** 生成账单请求（不填 leaseId 则为组织内所有活跃租约生成） */
export class GenerateBillsDto {
  @IsOptional()
  @IsUUID()
  leaseId?: string;

  @IsOptional()
  @IsDateString()
  today?: string;
}
