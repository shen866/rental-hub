import { PartialType } from '@nestjs/mapped-types';
import { CreateLandlordDto } from './create-landlord.dto';

/** 更新房东请求（全部字段可选） */
export class UpdateLandlordDto extends PartialType(CreateLandlordDto) {}
