import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ListOptionDto } from '../../../common/dto/list-option.dto';

export class SearchApartmentOptionsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  keyword?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1536)
  cursor?: string;
}

export class SearchApartmentOptionsResultDto {
  @ApiProperty({ type: [ListOptionDto] })
  items: ListOptionDto[];

  @ApiPropertyOptional({ description: '下一批结果的游标，末批省略。' })
  nextCursor?: string;
}
