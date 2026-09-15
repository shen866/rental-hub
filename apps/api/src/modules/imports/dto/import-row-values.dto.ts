import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/** 错误行当前值：文件仍是事实源，values 为套用覆盖层后的合并值 */
export class ImportRowValuesDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: '文件原值（该表全部列，空值为 null）',
  })
  fileValues: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: '合并覆盖层后的当前值',
  })
  values: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: '当前生效的覆盖层（field → value）',
  })
  corrections: Record<string, unknown>;
}

/** 在线修正错误行：upsert 覆盖层或还原为文件值；不触发重校验，保存后由前端调 refresh */
export class UpdateImportRowDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      '要覆盖的列值（field → value，value 存 jsonb 原值，字符串最多 1000 字；null 表示置空）',
  })
  @IsOptional()
  @IsObject()
  set?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: [String],
    description: '要还原为文件值的列（field，必须是该工作表已知列）',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  revert?: string[];

  @ApiPropertyOptional({ description: '修正原因' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
