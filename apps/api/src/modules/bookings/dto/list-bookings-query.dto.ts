import { IsUUID, IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListBookingsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() bookingId?: string;
  /** 在当前公寓核对原定金请求。 */
  @IsOptional() @IsUUID() requestId?: string;
  /** OPEN 仅返回尚未结束的预订。 */
  @IsOptional()
  @IsIn(['OPEN'])
  status?: 'OPEN';

  /** 搜索联系人、手机号或备注。 */
  @IsOptional()
  @IsString()
  keyword?: string;
}
