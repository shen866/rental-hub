import { IsArray, IsString, MinLength } from 'class-validator';

export class RepairRolePermissionsDto {
  @IsArray() @IsString({ each: true }) permissions: string[];
  @IsString() @MinLength(1) reason: string;
}
