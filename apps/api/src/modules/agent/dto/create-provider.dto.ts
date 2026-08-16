import { IsNotEmpty, IsString, IsUrl } from 'class-validator';

/** 创建 LLM 提供商请求 */
export class CreateProviderDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsUrl({ require_tld: false }, { message: 'baseUrl 必须是合法的 URL' })
  baseUrl: string;

  @IsString()
  @IsNotEmpty()
  apiKey: string;

  @IsString()
  @IsNotEmpty()
  model: string;
}
