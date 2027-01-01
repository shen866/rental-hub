import { ApiProperty } from '@nestjs/swagger';
import { RoomStatus } from '../../apartments/entities/room.entity';
import { MeterReadingTaskStatus } from '../utils/reading-task-status';

/** 分表抄表任务（一条 = 一个租约的某一个应抄月份，水电合并为一条任务） */
export class MeterReadingTaskDto {
  /** 任务标识：`${leaseId}:${month}` */
  taskId: string;

  /** 租约 id */
  leaseId: string;

  /** 租客 id */
  tenantId: string;

  /** 房间 id */
  roomId: string;

  /** 房间号 */
  roomNo: string;

  @ApiProperty({ type: Number, nullable: true, description: '房间所在楼层' })
  floor: number | null;

  @ApiProperty({ enum: RoomStatus, description: '当前房间状态' })
  roomStatus: RoomStatus;

  /** 公寓 id */
  apartmentId: string;

  /** 公寓名称 */
  apartmentName: string;

  /** 应抄月份（YYYY-MM） */
  month: string;

  /** 该月读数对应的出账日（倒计时/逾期判定依据） */
  billingDate: Date;

  /** 租约起始日（缺初始读数任务展示用） */
  startDate: Date;

  /** 本月已登记的水表读数 */
  currentWaterValue: number | null;
  /** 本月已登记的电表读数 */
  currentPowerValue: number | null;

  /** 应参照的上一期应抄月份（应抄序列前一期；首期任务为 null） */
  previousWaterMonth: string | null;

  /** 上一期应抄月份的水表读数（未记录时为 null，前端提示待补录） */
  previousWaterValue: number | null;

  /** 应参照的上一期应抄月份（应抄序列前一期；首期任务为 null） */
  previousPowerMonth: string | null;

  /** 上一期应抄月份的电表读数（未记录时为 null，前端提示待补录） */
  previousPowerValue: number | null;

  /** 下期（本期之后）已登记水表读数月份（无则 null，录入上限提示用） */
  nextWaterMonth: string | null;

  /** 下期已登记水表读数（无则 null，本期读数不得大于它） */
  nextWaterValue: number | null;

  /** 下期（本期之后）已登记电表读数月份（无则 null） */
  nextPowerMonth: string | null;

  /** 下期已登记电表读数（无则 null，本期读数不得大于它） */
  nextPowerValue: number | null;

  /** 抄表任务状态：缺初始读数 > 任务逾期 > 待抄表 */
  readingStatus: MeterReadingTaskStatus;
}
