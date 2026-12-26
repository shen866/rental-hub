import { useIsMutating } from '@tanstack/react-query';
import { type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { Choice, Flex, FormItem } from '../../components/ui';
import CashRecovery from '../bills/CashRecovery';

/** 单据页面只从已授权范围选取操作对象。切换时卸载全部旧表单。 */
export function ApartmentPage({
  children,
}: {
  children: (id: string) => ReactNode;
}) {
  const { scope, label } = useScope();
  const [params, set] = useSearchParams();
  const busy = useIsMutating() > 0;
  const view = params.get('view');
  const only = scope.apartments.length === 1 ? scope.apartments[0] : undefined;
  const id = params.get('apt') ?? only?.apartmentId ?? '';
  const member = scope.apartments.find((a) => a.apartmentId === id);
  if (!scope.apartments.length)
    return <Notice message="当前公寓组合没有可操作的公寓" />;
  return (
    <Flex
      direction="column"
      gap="card-gap"
      className="tw:w-full tw:max-w-3xl tw:mx-auto"
    >
      {only && member ? (
        <strong className="tw:wrap-anywhere">
          办理公寓 · {label(id, member.name)}
        </strong>
      ) : (
        <FormItem label="办理公寓">
          <Choice
            label="办理公寓"
            value={member ? id : ''}
            disabled={busy}
            onChange={(next) =>
              set(
                view
                  ? { apt: next, view }
                  : params.get('item') === 'new'
                    ? { apt: next, item: 'new' }
                    : { apt: next },
                { replace: true },
              )
            }
            options={[
              ...(!member
                ? [
                    {
                      value: '',
                      label: id ? '请重新选择公寓' : '请选择公寓',
                      disabled: true,
                    },
                  ]
                : []),
              ...scope.apartments.map((a) => ({
                value: a.apartmentId,
                label: label(a.apartmentId, a.name),
              })),
            ]}
          />
        </FormItem>
      )}
      {member ? (
        <Flex direction="column" gap="card-gap" key={id}>
          <CashRecovery member={member} />
          {children(id)}
        </Flex>
      ) : id ? (
        <Notice message="原公寓不在当前公寓组合中，请重新选择" />
      ) : null}
    </Flex>
  );
}
