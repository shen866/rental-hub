import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const formats = [
  'chat',
  'responses',
  'anthropic',
  'gemini',
  'custom',
] as const;
export class ModelOptionsDto {
  /** 自定义配置可以使用与官方预设相同的地址。 */
  @IsOptional() @IsBoolean() manual?: boolean;
  /** 自定义协议的请求体，使用 JSON 字符串占位符。 */
  @IsOptional() @IsString() @MaxLength(8192) requestTemplate?: string;
  /** 点分路径，数组下标用数字，$ 表示整个响应。 */
  @IsOptional()
  @Matches(/^(?:\$|[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)$/)
  @MaxLength(256)
  responsePath?: string;
  /** Bearer 或承载原始密钥的请求头名称。 */
  @IsOptional() @Matches(/^[a-zA-Z][a-zA-Z0-9-]{0,63}$/) keyHeader?: string;
  @IsOptional() @IsString() @MaxLength(60) name?: string;
  @ApiProperty({ enum: formats })
  @IsIn(formats)
  format!: (typeof formats)[number];
  /** HTTPS 完整接口地址。Gemini 支持 {model} 占位符。 */
  @IsString() @MaxLength(1024) url!: string;
  @Matches(/^[\w.:/-]{1,160}$/) model!: string;
  @IsInt() @Min(2048) @Max(4000000) contextWindow!: number;
  @IsInt() @Min(128) @Max(3998976) maxOutputTokens!: number;
  @IsInt() @Min(2) @Max(60) timeoutSeconds!: number;
  @IsInt() @Min(1) @Max(3) maxCalls!: number;
}
export class SaveImportModelDto extends ModelOptionsDto {
  @IsOptional() @IsInt() @Min(1) id?: number;
  /** 留空保留已保存的密钥。 */
  @IsOptional() @Matches(/^[!-~]{1,2048}$/) apiKey?: string;
  @IsOptional() @IsBoolean() clearKey?: boolean;
}
export class ImportModelViewDto extends ModelOptionsDto {
  id!: number;
  isDefault!: boolean;
  hasKey!: boolean;
}
export class ImportModelSwitchDto {
  @IsBoolean() enabled!: boolean;
}
export class ImportModelListDto extends ImportModelSwitchDto {
  @ApiProperty({ type: [ImportModelViewDto] }) models!: ImportModelViewDto[];
}
export class ModelProbeDto {
  success!: boolean;
}

export class ModelCatalogRequestDto {
  /** 必须完全匹配内置的推理接口，由服务端决定目录地址。 */
  @IsString() @MaxLength(1024) url!: string;
  @IsOptional() @IsInt() @Min(1) id?: number;
  @IsOptional() @Matches(/^[!-~]{1,2048}$/) apiKey?: string;
}
export class CatalogModelDto {
  id!: string;
  @ApiProperty({ required: false }) contextWindow?: number;
  @ApiProperty({ required: false }) maxOutputTokens?: number;
}
export class ModelCatalogDto {
  @ApiProperty({ type: [CatalogModelDto] }) models!: CatalogModelDto[];
}
