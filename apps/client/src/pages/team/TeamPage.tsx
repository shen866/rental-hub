import { useNavigate } from 'react-router-dom';
import { useAccountAccessControllerChoices } from '@rental-hub/api-client';
import { usePortfolio } from '../../auth/usePortfolio';
import { Card, Drawer, ListRow, Button, Flex } from '../../components/ui';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';

import Team from './Team';

/** 同一时间只操作一栋公寓，切换时卸载旧表单，独立换取成员管理凭证。 */
export default function TeamPage() {
  const { scope, label, refresh, can } = useScope();
  const portfolio = usePortfolio();
  const addresses = useAccountAccessControllerChoices();
  const navigate = useNavigate();
  const busy = useIsMutating() > 0;
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(
    () =>
      scope.apartments.find((a) => a.apartmentId === params.get('apt'))
        ?.apartmentId ?? '',
  );
  const choices = scope.apartments.filter((a) =>
    can(a.apartmentId, 'user:manage'),
  );
  const id = choices.find((a) => a.apartmentId === selected)?.apartmentId;
  const target = useQuery({
    queryKey: [...scope.queryKey, id, 'team-session'],
    queryFn: () => scope.enter(id),
    enabled: !!id,
    staleTime: Infinity,
  });
  if (!id && choices.length)
    return (
      <Drawer title="成员与岗位" onClose={() => void navigate('/')}>
        <Card>
          <h3>选择公寓</h3>
          {choices.map((a) => {
            const rooms = portfolio.cards?.find(
              (c) => c.apartmentId === a.apartmentId,
            )?.rooms;
            return (
              <ListRow
                key={a.apartmentId}
                icon="Team"
                title={label(a.apartmentId, a.name)}
                description={
                  addresses.data?.data.find(
                    (c) => c.apartmentId === a.apartmentId,
                  )?.address
                }
                tail={rooms === undefined ? '—' : rooms + ' 间'}
                onClick={() => setSelected(a.apartmentId)}
              />
            );
          })}
        </Card>
      </Drawer>
    );
  if (!id)
    return (
      <Notice message="当前经营范围内没有可管理成员的公寓，请切换范围或联系所有者。" />
    );
  return (
    <Flex direction="column" gap="card-gap">
      <Button appearance="link" disabled={busy} onClick={() => setSelected('')}>
        返回选择公寓
      </Button>
      {target.error ? (
        <Notice error={target.error} retry={refresh} />
      ) : !target.data ? (
        <Notice message="正在验证管理权限…" />
      ) : (
        <Team
          key={id}
          target={target.data}
          owner={can(id, 'ownership:transfer')}
        />
      )}
    </Flex>
  );
}
