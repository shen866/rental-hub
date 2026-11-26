import { IsBoolean, ValidateIf, IsString } from 'class-validator';

export class UpdateMemberDto {
  @IsString()
  @ValidateIf((_, value) => value !== undefined)
  username?: string;

  @IsString()
  @ValidateIf((_, value) => value !== undefined)
  roleId?: string;

  @IsBoolean()
  @ValidateIf((_, value) => value !== undefined)
  disabled?: boolean;
}
