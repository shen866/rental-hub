import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
export class FlowQueryDto extends PaginationQueryDto {
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d\d-\d\d$/) from: string;
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d\d-\d\d$/) to: string;
  @IsOptional() @IsIn(['收入', '支出']) direction?: string;
  @IsOptional() @IsString() @MaxLength(30) kind?: string;
  @IsOptional() @IsString() @MaxLength(30) method?: string;
  @IsOptional() @IsString() @MaxLength(100) keyword?: string;
}
export class FlowEntryDto {
  id: string;
  source: string;
  reference: string;
  at: string;
  amount: number;
  kind: string;
  method: string;
  title: string;
  note?: string;
  original?: string;
}
export class FlowResultDto {
  items: FlowEntryDto[];
  total: number;
  income: number;
  expense: number;
}
