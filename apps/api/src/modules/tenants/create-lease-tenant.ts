import { EntityManager } from 'typeorm';
import { nullableText } from '../../common/utils/nullable-text';
import { Tenant, tenantProfileStatus } from './entities/tenant.entity';
/** 签约时独立保存本合同的租客资料，签约失败后一并回滚。 */
export async function createLeaseTenant(
  manager: EntityManager,
  data: {
    name?: string | null;
    phone?: string | null;
    emergencyContact?: string;
    idNumber?: string;
    note?: string;
  } | null = {},
): Promise<Tenant> {
  const name = nullableText(data?.name) ?? null;
  return manager.getRepository(Tenant).save({
    ...data,
    name,
    phone: nullableText(data?.phone) ?? null,
    emergencyContact: nullableText(data?.emergencyContact),
    idNumber: nullableText(data?.idNumber),
    note: nullableText(data?.note),
    profileStatus: tenantProfileStatus(name),
  });
}
