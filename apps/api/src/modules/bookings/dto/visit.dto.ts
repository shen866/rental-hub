import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class VisitQueryDto extends PaginationQueryDto {}
export class VisitInputDto {
  @IsOptional() @IsString() @MaxLength(100) region?: string;
  @IsOptional() @IsString() @MaxLength(100) layout?: string;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) minRent?: number;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) maxRent?: number;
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
  canManage: boolean;
  @ApiProperty({ type: String, nullable: true }) originalRoomNo: string | null;
  version: number;
  @ApiProperty({ type: String, nullable: true }) closedAt: string | null;
}
