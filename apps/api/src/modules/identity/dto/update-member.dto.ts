import {
  IsArray,
  ArrayUnique,
  IsUUID,
  IsOptional,
  IsBoolean,
  ValidateIf,
  IsString,
} from 'class-validator';

export class UpdateMemberDto {
  @IsString()
  @ValidateIf((_, value) => value !== undefined)
  username?: string;

  @IsString()
  @ValidateIf((_, value) => value !== undefined)
  roleId?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  additionalRoleIds?: string[];

  @IsBoolean()
  @ValidateIf((_, value) => value !== undefined)
  disabled?: boolean;
}
