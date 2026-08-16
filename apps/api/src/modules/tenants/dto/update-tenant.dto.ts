import { PartialType } from '@nestjs/mapped-types';
import { CreateTenantDto } from './create-tenant.dto';

/** 更新租客请求（全部字段可选） */
export class UpdateTenantDto extends PartialType(CreateTenantDto) {}
