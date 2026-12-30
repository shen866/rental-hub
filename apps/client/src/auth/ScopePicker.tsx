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
import { Button, Drawer, Flex } from '../components/ui';
import { apartmentNames } from './apartmentNames';
import { usePortfolio } from './usePortfolio';
import { useNavigate } from 'react-router-dom';
import Invitations from './Invitations';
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
  /** 标记当前公寓组合并展示组合规模和成员公寓。 */
  function option(value: Selection, summary: string, names?: string[]) {
    const selected = current.type === value.type && current.id === value.id;
    return (
      <PortfolioOption
        title={value.name}
        key={value.id ?? 'all'}
        all={value.type === 'ALL'}
        summary={summary}
        names={names}
        active={selected}
        onClick={() => onSelect(value)}
      />
    );
  }
  return (
    <Drawer title="切换公寓组合" onClose={onClose}>
      {option(all, portfolio.total, choices.data?.data.map(display))}
      <Flex align="center" justify="space-between" gap="sm" wrap>
        <h3>自定义组合</h3>
        <Button
          appearance="link"
          onClick={() => {
            onClose();
            void navigate('/apartment-groups');
          }}
        >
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
            g.apartments.map(display),
          ),
        )
      ) : (
        '暂无组合'
      )}
    </Drawer>
  );
}
