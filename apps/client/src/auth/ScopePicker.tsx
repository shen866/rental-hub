import {
  getAccountAccessControllerChoicesQueryKey,
  getAccountAccessControllerInboxQueryKey,
  getAccountAccessControllerSelfQueryKey,
  getApartmentGroupsControllerListQueryKey,
  useAccountAccessControllerChoices,
  useApartmentGroupsControllerList,
} from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Notice } from '../components/business';
import { Button, Drawer, Grid, Flex } from '../components/ui';
import { usePortfolio } from './usePortfolio';
import Groups from './Groups';
import Invitations from './Invitations';
import { PortfolioOption } from './PortfolioOption';
import Provision from './Provision';

import type { Selection } from './useScope';
export type { Selection } from './useScope';
export const all: Selection = { type: 'ALL', name: '全部公寓' };

/** 从账号可用范围选择，空组合保持可选，不自动扩大到全部。 */
export default function ScopePicker({
  current,
  onTeam,
  initial,
  onSelect,
  onClose,
}: {
  initial?: 'create' | 'join' | 'groups';
  current: Selection;
  onTeam: () => void;
  onSelect: (value: Selection, initialize?: boolean) => void;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const portfolio = usePortfolio();
  const [task, setTask] = useState<'create' | 'join' | 'groups' | 'newGroup'>(
    initial,
  );
  const groups = useApartmentGroupsControllerList();
  const choices = useAccountAccessControllerChoices();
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
      task === 'join' ? current : { type: 'APARTMENT', id, name },
      task === 'create',
    );
  }
  const back = () => (initial ? onClose() : setTask(undefined));
  if (task === 'groups' || task === 'newGroup')
    return (
      <Groups
        creating={task === 'newGroup'}
        onClose={back}
        current={current}
        onSelect={onSelect}
      />
    );
  if (task === 'create') return <Provision onClose={back} enter={enter} />;
  if (task === 'join') return <Invitations onClose={back} enter={enter} />;
  /** 标记当前范围并展示组合规模或公寓地址。 */
  function option(value: Selection, description?: string, names?: string[]) {
    const selected = current.type === value.type && current.id === value.id;
    return (
      <PortfolioOption
        title={value.name}
        key={value.id ?? 'all'}
        all={value.type === 'ALL'}
        summary={description ?? ''}
        names={names}
        active={selected}
        onClick={() => onSelect(value)}
      />
    );
  }
  return (
    <Drawer title="切换公寓组合" onClose={onClose}>
      {option(
        all,
        portfolio.total,
        choices.data?.data.map((a) => a.name),
      )}
      <Flex align="center" justify="space-between" gap="sm" wrap>
        <h3>公寓组合</h3>
        <Button appearance="link" onClick={() => setTask('newGroup')}>
          新建组合
        </Button>
        <Button appearance="link" onClick={() => setTask('groups')}>
          管理组合
        </Button>
      </Flex>
      {groups.error ? (
        <Notice
          error={groups.error}
          busy={groups.isFetching}
          retry={() => void groups.refetch()}
        />
      ) : !groups.data ? (
        '加载中…'
      ) : groups.data.data.length ? (
        groups.data.data.map((g) =>
          option(
            { type: 'GROUP', id: g.id, name: g.name },
            portfolio.summary(g),
            g.apartments.map((a) => a.name),
          ),
        )
      ) : (
        '暂无组合'
      )}
      <h3>单个公寓</h3>
      {choices.error ? (
        <Notice
          error={choices.error}
          busy={choices.isFetching}
          retry={() => void choices.refetch()}
        />
      ) : !choices.data ? (
        '加载中…'
      ) : choices.data.data.length ? (
        choices.data.data.map((a) =>
          option(
            { type: 'APARTMENT', id: a.apartmentId, name: a.name },
            choices.data.data.some(
              (b) => a.apartmentId !== b.apartmentId && a.name === b.name,
            )
              ? a.address + ' · ' + a.apartmentId.slice(-6)
              : a.address,
          ),
        )
      ) : (
        '暂无公寓'
      )}
      <Grid columns={2}>
        <Button onClick={() => setTask('create')}>新建公寓</Button>
        <Button appearance="option" onClick={() => setTask('join')}>
          加入公寓
        </Button>
      </Grid>
      <Button appearance="option" onClick={onTeam}>
        成员与岗位<small>{current.name} ›</small>
      </Button>
    </Drawer>
  );
}
