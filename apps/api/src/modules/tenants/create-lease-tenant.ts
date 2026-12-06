import { EntityManager } from 'typeorm';
import { nullableText } from '../../common/utils/nullable-text';
import { Tenant, TenantProfileStatus } from './entities/tenant.entity';
/** 签约时独立保存本合同的租客资料，签约失败后一并回滚。 */
export async function createLeaseTenant(
  manager: EntityManager,
  data: {
    name: string;
    phone: string;
    emergencyContact?: string;
    idNumber?: string;
    note?: string;
  },
): Promise<Tenant> {
  return manager.getRepository(Tenant).save({
    ...data,
    name: data.name.trim(),
    emergencyContact: nullableText(data.emergencyContact),
    idNumber: nullableText(data.idNumber),
    note: nullableText(data.note),
    profileStatus: TenantProfileStatus.COMPLETE,
  });
}
