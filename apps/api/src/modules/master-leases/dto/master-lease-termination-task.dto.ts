import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  MasterLeaseTerminationStepStatus,
  MasterLeaseTerminationStepType,
} from '../entities/master-lease-termination-task-step.entity';
import { MasterLeaseTerminationTaskStatus } from '../entities/master-lease-termination-task.entity';

/** 强制清退任务单步进度 */
export class MasterLeaseTerminationStepDto {
  @ApiProperty({ description: '稳定步骤标识（lease:<id> / master-lease）' })
  stepKey: string;

  @ApiProperty({ enum: MasterLeaseTerminationStepType })
  stepType: MasterLeaseTerminationStepType;

  @ApiPropertyOptional({ description: '租约 id（房东侧终止步骤为空）' })
  leaseId?: string | null;

  @ApiPropertyOptional({ description: '房间号快照' })
  roomNo?: string | null;

  @ApiProperty({ enum: MasterLeaseTerminationStepStatus })
  status: MasterLeaseTerminationStepStatus;

  @ApiPropertyOptional({ description: '退租产生的验收单 id' })
  checkoutId?: string | null;

  @ApiPropertyOptional({ description: '失败原因' })
  error?: string | null;

  @ApiPropertyOptional()
  startedAt?: Date | null;

  @ApiPropertyOptional()
  completedAt?: Date | null;
}

/** 强制清退任务详情（供前端轮询展示进度） */
export class MasterLeaseTerminationTaskDto {
  @ApiProperty()
  taskId: string;

  @ApiProperty()
  masterLeaseId: string;

  @ApiProperty({ enum: MasterLeaseTerminationTaskStatus })
  status: MasterLeaseTerminationTaskStatus;

  @ApiPropertyOptional({ description: '当前执行步骤' })
  currentStep?: string | null;

  @ApiPropertyOptional({ description: '整体失败原因' })
  error?: string | null;

  @ApiPropertyOptional({ description: '最终房东侧验收单 id' })
  checkoutId?: string | null;

  @ApiPropertyOptional({ description: '最终房东侧结算单 id' })
  settlementId?: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiPropertyOptional()
  startedAt?: Date | null;

  @ApiPropertyOptional()
  completedAt?: Date | null;

  @ApiProperty({ type: [MasterLeaseTerminationStepDto] })
  steps: MasterLeaseTerminationStepDto[];
}
