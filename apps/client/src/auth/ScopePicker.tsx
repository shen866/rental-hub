import { Button } from '../components/ui/Controls';
import { FieldPair } from '../components/ui/Layout';
import { useState } from 'react';
import Groups from './Groups';
import { useQueryClient } from '@tanstack/react-query';
import {
  getAccountAccessControllerChoicesQueryKey,
  getAccountAccessControllerInboxQueryKey,
  getAccountAccessControllerSelfQueryKey,
  getApartmentGroupsControllerListQueryKey,
} from '@rental-hub/api-client';
import Provision from './Provision';
import Invitations from './Invitations';
import { PortfolioOption } from '../components/business/Cards';
import {
  useAccountAccessControllerChoices,
  useApartmentGroupsControllerList,
  type ResolveOperatingScopeDto,
} from '@rental-hub/api-client';
import Drawer from '../components/ui/Drawer';
import Notice from '../components/ui/Notice';

export type Selection = Pick<ResolveOperatingScopeDto, 'type' | 'id'> & {
  name: string;
};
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
  onSelect: (value: Selection) => void;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [task, setTask] = useState<'create' | 'join' | 'groups'>(initial);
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
    onSelect({ type: 'APARTMENT', id, name });
  }
  const back = () => (initial ? onClose() : setTask(undefined));
  if (task === 'groups')
    return <Groups onClose={back} current={current} onSelect={onSelect} />;
  if (task === 'create') return <Provision onClose={back} enter={enter} />;
  if (task === 'join') return <Invitations onClose={back} enter={enter} />;
  /** 标记当前范围并展示组合规模或公寓地址。 */
  function option(value: Selection, description?: string) {
    const selected = current.type === value.type && current.id === value.id;
    return (
      <PortfolioOption
        title={value.name}
        key={value.id ?? 'all'}
        all={value.type === 'ALL'}
        summary={description ?? ''}
        active={selected}
        onClick={() => onSelect(value)}
      />
    );
  }
  return (
    <Drawer title="切换经营范围" onClose={onClose}>
      <FieldPair>
        <Button onClick={() => setTask('create')}>新建公寓</Button>
        <Button variant="option" onClick={() => setTask('join')}>
          加入公寓
        </Button>
      </FieldPair>
      <Button variant="option" onClick={onTeam}>
        成员与岗位<small>{current.name} ›</small>
      </Button>
      {option(all)}
      <div className="line">
        <h3>公寓组合</h3>
        <Button variant="link" onClick={() => setTask('groups')}>
          管理组合
        </Button>
      </div>
      {groups.error ? (
        <Notice error={groups.error} retry={() => void groups.refetch()} />
      ) : !groups.data ? (
        '加载中…'
      ) : groups.data.data.length ? (
        groups.data.data.map((g) =>
          option(
            { type: 'GROUP', id: g.id, name: g.name },
            g.apartmentCount + ' 栋',
          ),
        )
      ) : (
        '暂无组合'
      )}
      <h3>单个公寓</h3>
      {choices.error ? (
        <Notice error={choices.error} retry={() => void choices.refetch()} />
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
    </Drawer>
  );
}
