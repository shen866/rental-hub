import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsString, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { LeaseContractStatus } from './lease-response.dto';

export const LeaseListStatus = {
  ...LeaseContractStatus,
  OCCUPIED: 'OCCUPIED',
  EFFECTIVE: 'EFFECTIVE',
  CHECKOUT_PLANNED: 'CHECKOUT_PLANNED',
} as const;

type LeaseListStatus = (typeof LeaseListStatus)[keyof typeof LeaseListStatus];

const startPeriods = ['WEEK', 'MONTH'] as const;
const sortFields = ['roomNo', 'createdAt'] as const;

/** 租约列表查询条件 */
export class ListLeasesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @ApiPropertyOptional({ enum: LeaseListStatus })
  @IsEnum(LeaseListStatus)
  status?: LeaseListStatus;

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
}
