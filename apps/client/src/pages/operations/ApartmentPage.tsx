import { useIsMutating } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ApartmentChoices } from '../../components/business/ApartmentChoices';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useApartmentLabel } from '../../auth/useApartmentLabel';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { Button, Card, Drawer, Flex } from '../../components/ui';
import CashRecovery from '../bills/CashRecovery';

/** 单据页面只从已授权范围选取操作对象。切换时卸载全部旧表单。 */
export function ApartmentPage({
  children,
}: {
  children: (id: string) => ReactNode;
}) {
  const { scope } = useScope();
  const [params, set] = useSearchParams();
  const busy = useIsMutating() > 0;
  const { pathname } = useLocation();
  const fromDetail = params.get('from') === 'apartment';
  const [switching, switchApartment] = useState(false);
  const contracts = pathname === '/contracts';
  const view = params.get('view');
  const only = scope.apartments.length === 1 ? scope.apartments[0] : undefined;
  const id = params.get('apt') ?? only?.apartmentId ?? '';
  const apartmentName = useApartmentLabel(id);
  const member = scope.apartments.find((a) => a.apartmentId === id);
  function select(apt: string) {
    switchApartment(false);
    if (apt !== id)
      set(
        view
          ? { apt, view }
          : params.get('item') === 'new'
            ? { apt, item: 'new' }
            : { apt },
        { replace: true },
      );
  }
  if (!scope.apartments.length)
    return <Notice message="当前公寓组合没有可操作的公寓" />;
  return (
    <Flex
      direction="column"
      gap="card-gap"
      className="tw:w-full tw:max-w-3xl tw:mx-auto"
    >
      {member ? (
        <Flex align="center" justify="space-between" gap="sm">
          <strong className="tw:min-w-0 tw:wrap-anywhere">
            办理公寓 · {apartmentName}
          </strong>
          {!only && !fromDetail && (
            <Button
              className="tw:shrink-0"
              appearance="link"
              disabled={busy}
              onClick={() => switchApartment(true)}
            >
              切换公寓
            </Button>
          )}
        </Flex>
      ) : (
        <Card>
          <h3>选择公寓</h3>
          <small>
            {pathname === '/fees'
              ? '管理费用名称、计量单位、默认单价与启用状态。'
              : contracts
                ? '查看当前合同、历史合同与接管信息。'
                : '设置出账时间、抄表提醒与工单验收规则。'}
          </small>
          <ApartmentChoices items={scope.apartments} onSelect={select} />
        </Card>
      )}
      {switching && (
        <Drawer title="选择公寓" onClose={() => switchApartment(false)}>
          <Card>
            <ApartmentChoices
              items={scope.apartments}
              onSelect={select}
              tail={(apt) => (apt === id ? '当前' : undefined)}
            />
          </Card>
        </Drawer>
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
