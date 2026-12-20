import { CheckOutline } from 'antd-mobile-icons';
import {
  useAccountAccessControllerChoices,
  useApartmentGroupsControllerList,
  type ResolveOperatingScopeDto,
} from '@rental-hub/api-client';
import Drawer from '../components/Drawer';
import Notice from '../components/Notice';

export type Selection = Pick<ResolveOperatingScopeDto, 'type' | 'id'> & {
  name: string;
};
export const all: Selection = { type: 'ALL', name: '全部公寓' };

/** 从账号可用范围选择，空组合保持可选，不自动扩大到全部。 */
export default function ScopePicker({
  current,
  onSelect,
  onClose,
}: {
  current: Selection;
  onSelect: (value: Selection) => void;
  onClose: () => void;
}) {
  const groups = useApartmentGroupsControllerList();
  const choices = useAccountAccessControllerChoices();
  /** 标记当前范围并展示组合规模或公寓地址。 */
  function option(value: Selection, description?: string) {
    const selected = current.type === value.type && current.id === value.id;
    return (
      <button
        className="option"
        key={value.id ?? 'all'}
        aria-pressed={selected}
        onClick={() => onSelect(value)}
      >
        <span>
          {value.name}
          {description && <small>{description}</small>}
        </span>
        {selected && <CheckOutline />}
      </button>
    );
  }
  return (
    <Drawer title="切换经营范围" onClose={onClose}>
      {option(all)}
      <h3>公寓组合</h3>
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
            a.address,
          ),
        )
      ) : (
        '暂无公寓'
      )}
    </Drawer>
  );
}
