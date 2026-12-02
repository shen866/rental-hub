import { IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListBookingsQueryDto extends PaginationQueryDto {
  /** OPEN 仅返回尚未结束的预订。 */
  @IsOptional()
  @IsIn(['OPEN'])
  status?: 'OPEN';

  /** 搜索联系人、手机号或备注。 */
  @IsOptional()
  @IsString()
  keyword?: string;
}
