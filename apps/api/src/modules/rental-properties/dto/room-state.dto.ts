import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsUUID, Matches } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class RoomStateQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: '起始上海业务日，默认今天',
    format: 'date',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @ApiPropertyOptional({
    description:
      '含结束日，默认与起始日相同，最多 62 天，每页房间数与天数乘积不超过 10000',
    format: 'date',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @IsOptional()
  @IsUUID()
  roomId?: string;
}

const operations = ['PREPARING', 'OPERATING', 'CLOSED', 'UNKNOWN'] as const;
const occupancy = ['VACANT', 'OCCUPIED', 'UNKNOWN'] as const;
const fulfillment = ['NONE', 'PENDING_MOVE_IN', 'ONGOING', 'UNKNOWN'] as const;
const booking = ['NONE', 'RESERVED', 'UNKNOWN'] as const;
const plans = [
  'NONE',
  'CHECKOUT',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'HANDOVER',
  'UNKNOWN',
] as const;
const maintenance = ['NONE', 'BLOCKING', 'UNKNOWN'] as const;
const signing = ['DIRECT', 'BOOKING_ONLY', 'BLOCKED', 'UNKNOWN'] as const;
const expiry = ['OPEN_ENDED', 'NORMAL', 'EXPIRING', 'EXPIRED'] as const;
const sources = ['HISTORY', 'CURRENT', 'PROJECTED', 'MISSING'] as const;

export class RoomDayDto {
  @ApiProperty({ format: 'date' }) day: string;
  @ApiProperty({
    enum: sources,
    description: '历史日终、当前快照、依据当前事实推演、缺少历史',
  })
  source: (typeof sources)[number];
  @ApiProperty({ enum: operations }) operation: (typeof operations)[number];
  @ApiProperty({ enum: occupancy }) occupancy: (typeof occupancy)[number];
  @ApiProperty({ enum: fulfillment }) fulfillment: (typeof fulfillment)[number];
  @ApiProperty({ enum: booking }) booking: (typeof booking)[number];
  @ApiProperty({
    enum: plans,
    description: '预约不解除占用。HANDOVER 表示已办理、待实际交接',
  })
  plan: (typeof plans)[number];
  @ApiProperty({ enum: maintenance, description: '仅标记影响出租的工单' })
  maintenance: (typeof maintenance)[number];
  @ApiProperty({
    enum: signing,
    description: '当日房态资格。实际办理仍校验租期、权限和锁内最新状态',
  })
  signing: (typeof signing)[number];
  @ApiPropertyOptional({
    enum: expiry,
    description: '租约查看权限可见，到期日含当天，30 天内为近期到期',
  })
  expiry?: (typeof expiry)[number];
  @ApiPropertyOptional({
    enum: ['ACTIVE', 'EXPIRED'],
    description: '占房合同当前登记状态，与日期推演的到期提示独立',
  })
  contractStatus?: 'ACTIVE' | 'EXPIRED';
  @ApiPropertyOptional({ format: 'uuid' }) leaseId?: string;
  @ApiPropertyOptional({ format: 'date' }) endDate?: string;
  @ApiPropertyOptional({ format: 'date' }) planDate?: string;
  @ApiPropertyOptional({ format: 'uuid', description: '仅允许从此预订转签' })
  bookingId?: string;
}

export class RoomTimelineDto {
  apartmentId: string;
  roomId: string;
  roomNo: string;
  @ApiProperty({ type: Number, nullable: true }) floor: number | null;
  @ApiProperty({ type: [RoomDayDto] }) days: RoomDayDto[];
}
export class RoomStatePageDto {
  @ApiProperty({ format: 'date' }) businessDay: string;
  @ApiProperty({ description: '总房间数，按房间分页' }) total: number;
  @ApiProperty({ type: [RoomTimelineDto] }) items: RoomTimelineDto[];
}
