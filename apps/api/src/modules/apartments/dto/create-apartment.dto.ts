import { IsNotEmpty, IsString } from 'class-validator';

/** 创建公寓请求 */
export class CreateApartmentDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  address: string;
}
