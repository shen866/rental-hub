import { IsString, Matches, MaxLength } from 'class-validator';

export class UpdateProfileDto {
  @IsString() @Matches(/\S/) @MaxLength(100) username: string;
}
