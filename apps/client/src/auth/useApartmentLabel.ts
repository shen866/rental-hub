import { useAccountAccessControllerChoices } from '@rental-hub/api-client';
import { apartmentNames } from '@rental-hub/frontend/apartmentNames';
import { useScope } from './useScope';

/** 单栋链接的经营范围只有一栋，仍按账号的同名公寓补充地址。 */
export function useApartmentLabel(id: string) {
  const { scope, label } = useScope();
  const choices = useAccountAccessControllerChoices({
    query: { enabled: !!id },
  });
  const member = scope.apartments.find((a) => a.apartmentId === id);
  if (!member) return '';
  return choices.data ? apartmentNames(choices.data.data)(member) : label(id);
}
