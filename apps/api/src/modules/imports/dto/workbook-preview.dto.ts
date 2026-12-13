import { SmartReviewDto } from './smart-review.dto';
import { ApiProperty } from '@nestjs/swagger';

import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SheetSuggestionDto {
  @ApiProperty({ description: '目标工作表键，映射留空表示跳过工作表' })
  @IsString()
  target!: string;

  @ApiProperty({
    type: [String],
    description: '按来源列顺序排列，空串表示未映射',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  fields!: string[];
}

export class SourceSheetDto {
  name!: string;
  headers!: string[];
  samples!: string[];
  suggestedTarget!: string;
  @ApiProperty({
    enum: ['detail', 'list'],
    required: false,
    description: '识别的记录布局；与目标台账共同决定解析器。',
  })
  layout?: 'detail' | 'list';
  @ApiProperty({ type: [SheetSuggestionDto] })
  suggestions!: SheetSuggestionDto[];
}

export class WorkbookPreviewDto {
  /** 将确认的映射绑定到本次预览的文件内容。 */
  digest!: string;
  @ApiProperty({ type: [SourceSheetDto] })
  sheets!: SourceSheetDto[];
}

export class SheetMappingDto extends SheetSuggestionDto {
  @IsString()
  name!: string;
}

export class SaveMappingDto {
  @IsString()
  digest!: string;

  @IsDateString()
  updatedAt!: string;

  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => SheetMappingDto)
  @ApiProperty({ type: [SheetMappingDto] })
  sheets!: SheetMappingDto[];
}

export class WorkbookReviewDto extends WorkbookPreviewDto {
  @ApiProperty({ type: () => SmartReviewDto, required: false })
  smart?: SmartReviewDto;
  @ApiProperty({ type: [SheetMappingDto] })
  mapping!: SheetMappingDto[];

  @ApiProperty({ type: [String] })
  issues!: string[];
}
