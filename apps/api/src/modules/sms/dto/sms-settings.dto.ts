import {
  IsBoolean,
  IsInt,
  Min,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class SmsOptionsDto {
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
  @IsInt() @Min(0) revision: number;
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Matches(/\S/)
  channelId?: string;
  @IsString() @Matches(/\S/) @MaxLength(40) name: string;
  /** 留空保留同一接口原凭证 */
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^[!-~]{1,512}$/)
  secret?: string;
}
export class SmsChannelDto extends SmsOptionsDto {
  id: string;
  name: string;
  hasSecret: boolean;
  fromEnvironment: boolean;
}
export class SmsSettingsDto {
  enabled: boolean;
  revision: number;
  currentId: string;
  channels: SmsChannelDto[];
}
export class SelectSmsChannelDto {
  @IsInt() @Min(0) revision: number;
  @IsString() @Matches(/\S/) channelId: string;
  @IsBoolean() enabled: boolean;
}
export class SmsCredentialDto {
  credential: string;
}
export class RevealSmsCredentialDto {
  @IsString() @Matches(/\S/) channelId: string;
  @IsInt() @Min(0) revision: number;
}
export class TestSmsDto {
  @IsString() @Matches(/\S/) channelId: string;
  @IsInt() @Min(0) revision: number;
  @Matches(/^1[3-9]\d{9}$/, { message: '请输入正确的手机号' }) phone: string;
}
