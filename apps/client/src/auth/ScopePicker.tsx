import {
  getAccountAccessControllerChoicesQueryKey,
  getAccountAccessControllerInboxQueryKey,
  getAccountAccessControllerSelfQueryKey,
  getApartmentGroupsControllerListQueryKey,
  useAccountAccessControllerChoices,
  useApartmentGroupsControllerList,
} from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';

import { Notice } from '../components/business';
import { Button, Drawer, Grid, Empty, LoadingState } from '@rental-hub/ui';
import { apartmentNames } from '@rental-hub/frontend/apartmentNames';
import { usePortfolio } from './usePortfolio';
import { useNavigate } from 'react-router-dom';
import Invitations from './Invitations';
import { AllApartmentsOption } from './AllApartmentsOption';
import { ApartmentOption } from './ApartmentOption';
import { surfaceClasses } from '@rental-hub/ui/styles';
import { PortfolioOption } from './PortfolioOption';
import Provision from './Provision';

import type { Selection } from './useScope';
export type { Selection } from './useScope';
export const all: Selection = { type: 'ALL', name: '全部公寓' };

/** 切换当前账号的公寓组合，空组合保持可选，不自动扩大到全部。 */
export default function ScopePicker({
  current,
  initial,
  onSelect,
  onClose,
}: {
  initial?: 'create' | 'join';
  current: Selection;
  onSelect: (value: Selection, initialize?: boolean) => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const portfolio = usePortfolio();
  const groups = useApartmentGroupsControllerList();
  const choices = useAccountAccessControllerChoices();
  const display = apartmentNames(choices.data?.data ?? []);
  /** 成员关系变化后，下次打开选择器需要重新查询授权和额度。 */
  function enter(id: string, name: string) {
    for (const queryKey of [
      getAccountAccessControllerChoicesQueryKey(),
      getAccountAccessControllerSelfQueryKey(),
      getAccountAccessControllerInboxQueryKey(),
      getApartmentGroupsControllerListQueryKey(),
    ])
      void client.invalidateQueries({ queryKey, refetchType: 'none' });
    onSelect(
      initial === 'join' ? current : { type: 'APARTMENT', id, name },
      initial === 'create',
    );
  }
  if (initial === 'create')
    return <Provision onClose={onClose} enter={enter} />;
  if (initial === 'join')
    return <Invitations onClose={onClose} enter={enter} />;
  function manage(path: '/apartments' | '/apartment-groups') {
    onClose();
    void navigate(path);
  }
  return (
    <Drawer
      size="large"
      grouped
      title="切换公寓与组合"
      onClose={onClose}
      footer={
        <Grid columns={2} className="tw:w-full">
          <Button
            appearance="soft"
            icon="Building"
            onClick={() => manage('/apartments')}
          >
            公寓管理
          </Button>
          <Button
            appearance="soft"
            icon="Layers"
            onClick={() => manage('/apartment-groups')}
          >
            管理组合
          </Button>
        </Grid>
      }
    >
      <Grid columns={1} gap="sm">
        <AllApartmentsOption
          summary={portfolio.total}
          active={current.type === 'ALL'}
          onClick={() => onSelect(all)}
        />
        <h3 className="tw:mt-sm">自定义组合</h3>
        {groups.error ? (
          <Notice
            error={groups.error}
            busy={groups.isFetching}
            retry={() => void groups.refetch()}
          />
        ) : !groups.data ? (
          <LoadingState>正在读取组合…</LoadingState>
        ) : groups.data.data.length ? (
          groups.data.data.map((g) => (
            <PortfolioOption
              key={g.id}
              title={g.name}
              summary={portfolio.summary(g)}
              names={g.apartments.map(display)}
              active={current.type === 'GROUP' && current.id === g.id}
              onClick={() =>
                onSelect({ type: 'GROUP', id: g.id, name: g.name })
              }
            />
          ))
        ) : (
          <small>暂无组合，可在「管理组合」中新建。</small>
        )}
        <h3 className="tw:mt-sm">单栋公寓</h3>
        {choices.error ? (
          <Notice
            error={choices.error}
            busy={choices.isFetching}
            retry={() => void choices.refetch()}
          />
        ) : !choices.data ? (
          <LoadingState>正在读取公寓…</LoadingState>
        ) : choices.data.data.length ? (
          <div className={surfaceClasses + ' tw:overflow-hidden'}>
            {choices.data.data.map((a) => (
              <ApartmentOption
                key={a.apartmentId}
                name={a.name}
                address={a.addressDetail}
                role={a.isOwner ? '所有者' : '岗位 · ' + a.role}
                active={
                  current.type === 'APARTMENT' && current.id === a.apartmentId
                }
                onClick={() =>
                  onSelect({
                    type: 'APARTMENT',
                    id: a.apartmentId,
                    name: display(a),
                  })
                }
              />
            ))}
          </div>
        ) : (
          <Empty>暂无公寓，可在「公寓管理」中新建或加入。</Empty>
        )}
      </Grid>
    </Drawer>
  );
}
