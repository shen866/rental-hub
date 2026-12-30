import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
export class VoidLeaseDto {
  @IsOptional() @IsString() @Matches(/\S/) @MaxLength(500) reason?: string;
}
