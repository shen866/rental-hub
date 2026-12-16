import { IsString, Matches, MaxLength } from 'class-validator';

export class LoginAccountDto {
  /** 登录手机号或待绑定的历史账号 */
  @IsString()
  @Matches(/^\S+$/u, { message: '账号不能为空或包含空白字符' })
  @MaxLength(100)
  account: string;
}
