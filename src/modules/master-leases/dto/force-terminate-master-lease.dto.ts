import { IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { TerminateMasterLeaseDto } from './terminate-master-lease.dto';

/**
 * 强制清退请求（masterLease.forceTerminate）：
 * 在退房入参基础上追加清退损失（以该公寓 ExpenseItem(OTHER) 入账）。
 */
export class ForceTerminateMasterLeaseDto extends TerminateMasterLeaseDto {
  /** 强制清退造成的损失金额（押金纠纷/空置损失等一次性成本） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  evictionLoss?: number;

  /** 清退损失说明 */
  @IsOptional()
  @IsString()
  evictionLossNote?: string;
}
