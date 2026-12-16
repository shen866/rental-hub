import { AuthUserDto } from '../../identity';

/** 登录后返回账号凭证和脱敏资料。 */
export class AuthResponseDto {
  accessToken: string;
  user: AuthUserDto;
}
