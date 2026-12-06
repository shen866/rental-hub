import { ApiProperty } from '@nestjs/swagger';
import { MasterLeaseTerminationTaskStatus } from '../../master-leases/entities/master-lease-termination-task.entity';

/** 强制清退受理结果：任务已提交，前端按 taskId 轮询进度 */
export class ForceTerminateMasterLeaseResultDto {
  @ApiProperty({ description: '强制清退任务 id' })
  taskId: string;

  @ApiProperty({
    enum: MasterLeaseTerminationTaskStatus,
    description: '任务整体状态（受理后为 PENDING/RUNNING）',
  })
  status: MasterLeaseTerminationTaskStatus;
}
