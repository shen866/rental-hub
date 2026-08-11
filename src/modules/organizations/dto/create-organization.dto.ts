import { IsNotEmpty, IsString } from 'class-validator';

/** 创建组织请求 */
export class CreateOrganizationDto {
  @IsString()
  @IsNotEmpty()
  name: string;
}
