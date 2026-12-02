import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListBookingsQueryDto extends PaginationQueryDto {
  /** OPEN 仅返回尚未结束的预订。 */
  @IsOptional()
  @IsIn(['OPEN'])
  status?: 'OPEN';
}
