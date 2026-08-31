import { IsEnum } from 'class-validator';
import { ApartmentOperationStatus } from '../entities/apartment.entity';

/** 更新公寓物业经营状态请求 */
export class UpdateApartmentOperationStatusDto {
  @IsEnum(ApartmentOperationStatus)
  operationStatus: ApartmentOperationStatus;
}
