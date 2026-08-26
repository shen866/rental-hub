import { IsNotEmpty, IsString, IsUrl } from 'class-validator';

/** 验证 LLM 提供商配置请求（保存前预检） */
export class VerifyProviderDto {
  @IsUrl({ require_tld: false }, { message: 'baseUrl 必须是合法的 URL' })
  baseUrl: string;

  @IsString()
  @IsNotEmpty()
  apiKey: string;

  @IsString()
  @IsNotEmpty()
  model: string;
}
