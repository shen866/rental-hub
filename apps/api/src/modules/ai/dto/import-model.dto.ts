import { ApiProperty, PickType } from '@nestjs/swagger';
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
export class ServiceFieldsDto extends PickType(ModelOptionsDto, [
  'format',
  'url',
  'keyHeader',
  'requestTemplate',
  'responsePath',
] as const) {
  @IsString() @Matches(/\S/) @MaxLength(180) name!: string;
}
export class SaveAiServiceDto extends ServiceFieldsDto {
  @IsOptional() @IsInt() @Min(1) id?: number;
  @IsOptional() @Matches(/^[!-~]{1,2048}$/) apiKey?: string;
  @IsOptional() @IsBoolean() clearKey?: boolean;
}
export class AiServiceViewDto extends ServiceFieldsDto {
  id!: number;
  hasKey!: boolean;
  supportsCatalog!: boolean;
}
export class SaveAiModelDto extends PickType(ModelOptionsDto, [
  'model',
  'name',
  'contextWindow',
  'maxOutputTokens',
] as const) {
  @IsInt() @Min(1) serviceId!: number;
  @IsOptional() @IsInt() @Min(1) id?: number;
}
export class AiImportPolicyDto extends PickType(ModelOptionsDto, [
  'timeoutSeconds',
  'maxCalls',
] as const) {
  @IsBoolean() enabled!: boolean;
  /** 不指定时跟随系统默认模型。 */
  @IsOptional() @IsInt() @Min(1) modelId?: number;
}
export class ImportModelViewDto extends ModelOptionsDto {
  serviceId!: number;
  id!: number;
  isDefault!: boolean;
  hasKey!: boolean;
}
export class ImportModelSwitchDto {
  @IsBoolean() enabled!: boolean;
}
export class ImportModelListDto extends ImportModelSwitchDto {
  policy!: AiImportPolicyDto;
  assistant!: AiImportPolicyDto;
  @ApiProperty({ type: [AiServiceViewDto] }) services!: AiServiceViewDto[];
  @ApiProperty({ type: [ImportModelViewDto] }) models!: ImportModelViewDto[];
}
export class ModelProbeDto {
  success!: boolean;
}

export class ModelCatalogRequestDto {
  @IsOptional() @IsInt() @Min(1) serviceId?: number;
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
