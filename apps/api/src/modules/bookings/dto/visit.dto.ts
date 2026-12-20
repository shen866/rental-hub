import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class VisitQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() roomId?: string;
}
export class VisitInputDto {
  @IsUUID() roomId: string;
  @IsString() @Matches(/\S/) @MaxLength(100) contactName: string;
  @Matches(/^1\d{10}$/) phone: string;
  /** 按上海时间选择的带看时刻，精确到分钟。 */
  @IsISO8601({ strict: true })
  @Matches(/T\d\d:\d\d:00(?:\.000)?Z$/)
  startsAt: string;
  @IsString() @MaxLength(500) note: string;
}
export class UpdateVisitDto extends VisitInputDto {
  @IsInt() @Min(1) version: number;
  @IsBoolean() closed: boolean;
}
export class VisitDto extends VisitInputDto {
  id: string;
  roomNo: string;
  version: number;
  @ApiProperty({ type: String, nullable: true }) closedAt: string | null;
}
