import { IsNotEmpty, IsOptional, IsString, IsUrl } from 'class-validator';

/** 更新 LLM 提供商请求（全部字段可选） */
export class UpdateProviderDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsUrl({ require_tld: false }, { message: 'baseUrl 必须是合法的 URL' })
  baseUrl?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  apiKey?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  model?: string;
}
