import { IsOptional, IsUUID } from 'class-validator';

/** 生成账单请求（不填 leaseId 则为组织内所有活跃租约生成；按各租约自身出账日补出未出账单） */
export class GenerateBillsDto {
  @IsOptional()
  @IsUUID()
  leaseId?: string;
}
