import { PartialType } from '@nestjs/mapped-types';
import { CreateApartmentDto } from './create-apartment.dto';

/** 更新公寓请求（全部字段可选） */
export class UpdateApartmentDto extends PartialType(CreateApartmentDto) {}
