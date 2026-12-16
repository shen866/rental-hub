import { ApiProperty } from '@nestjs/swagger';
import type { User } from '../entities/user.entity';

export class AuthUserDto {
  id: string;
  account: string;
  smsRegistered: boolean;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;
  username: string;
  @ApiProperty({ type: Date, nullable: true }) disabledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toUserResponse(user: User): AuthUserDto {
  return {
    id: user.id,
    account: user.account,
    smsRegistered: user.smsRegistered,
    phone: user.phone,
    username: user.username,
    disabledAt: user.disabledAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
