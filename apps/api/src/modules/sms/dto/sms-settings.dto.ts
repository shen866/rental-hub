import {
  IsBoolean,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class SmsOptionsDto {
  @IsBoolean() enabled: boolean;
  @IsIn(['spug', 'custom']) provider: string;
  /** 公网地址。模板编码用 {secret} 占位。 */
  @IsString() @MaxLength(512) url: string;
  @IsIn(['GET', 'JSON', 'FORM']) method: string;
  /** JSON 字段映射 */
  @IsString() @MaxLength(4096) params: string;
  /** 可选密钥请求头，Bearer 表示标准令牌 */
  @IsString() @Matches(/^[A-Za-z0-9-]{0,64}$/) header: string;
  @Matches(/^[\w-]+(\.[\w-]+)*$/) @MaxLength(120) successPath: string;
  @IsString() @Matches(/\S/) @MaxLength(100) successValue: string;
}
export class SaveSmsSettingsDto extends SmsOptionsDto {
  /** 留空保留同一接口原凭证 */
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^[!-~]{1,512}$/)
  secret?: string;
}
export class SmsSettingsDto extends SmsOptionsDto {
  hasSecret: boolean;
  fromEnvironment: boolean;
}
export class TestSmsDto {
  @Matches(/^1[3-9]\d{9}$/, { message: '请输入正确的手机号' }) phone: string;
}
