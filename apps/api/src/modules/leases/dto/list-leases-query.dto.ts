import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsString, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { LeaseStatus } from '../entities/lease.entity';

const LeaseActivity = {
  OCCUPIED: 'OCCUPIED',
  EFFECTIVE: 'EFFECTIVE',
  TRANSFER_PLANNED: 'TRANSFER_PLANNED',
  CHECKOUT_PLANNED: 'CHECKOUT_PLANNED',
} as const;

type LeaseActivity = (typeof LeaseActivity)[keyof typeof LeaseActivity];

const startPeriods = ['WEEK', 'MONTH'] as const;
const sortFields = ['roomNo', 'createdAt'] as const;

/** 租约列表查询条件 */
export class ListLeasesQueryDto extends PaginationQueryDto {
  /** 仅办理记录入口批量读取本页合同的入住及变更时间。 */
  @IsOptional()
  @IsIn(['true'])
  @ApiPropertyOptional({ enum: ['true'] })
  includeHistory?: 'true';
  @IsOptional()
  @ApiPropertyOptional({ enum: LeaseStatus })
  @IsEnum(LeaseStatus)
  status?: LeaseStatus;

  @IsOptional()
  @ApiPropertyOptional({ enum: LeaseActivity })
  @IsEnum(LeaseActivity)
  activity?: LeaseActivity;

  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  @ApiPropertyOptional({
    enum: [...startPeriods],
    description: '按上海业务日筛选本周（周一起）或本月起租的租约。',
  })
  @IsOptional()
  @IsIn(startPeriods)
  startPeriod?: (typeof startPeriods)[number];

  @ApiPropertyOptional({
    enum: [...sortFields],
    description:
      '房间号按自然顺序升序排列，签约时间按租约创建时间倒序排列。省略时按签约时间。',
  })
  @IsOptional()
  @IsIn(sortFields)
  sortBy?: (typeof sortFields)[number];

  /** 匹配租约编号、房间号、公寓名称或租客姓名。 */
  @IsOptional()
  @IsString()
  keyword?: string;

  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiPropertyOptional({
    description: '按租客档案 ID 筛选租约。',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  tenantId?: string;
}
