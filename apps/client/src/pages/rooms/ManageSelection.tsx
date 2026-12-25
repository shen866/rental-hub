import { DeleteRooms } from './DeleteRooms';
import { useScope } from '../../auth/useScope';
import { clsx } from 'clsx';
import { useState } from 'react';
import { Matrix, roomStatusLabels } from '../../components/business';
import {
  DrawerFooter,
  Button,
  Empty,
  Choice,
  Flex,
  SearchField,
} from '../../components/ui';
import { money } from '../../lib/money';
import { type Listing } from './ListingEditor';
import { RoomLegend } from './RoomLegend';
import styles from './ManageSelection.module.css';

const maxRoomsPerDeletion = 100;
const filters = [
  { value: 'all', label: '全部房态' },
  ...Object.entries(roomStatusLabels).map(([value, label]) => ({
    value,
    label,
  })),
  { value: 'unpriced', label: '待定价' },
  { value: 'incomplete', label: '资料未全' },
];
function matches(r: Listing, filter: string) {
  if (filter === 'unpriced') return !(r.asking ?? r.rent);
  if (filter === 'incomplete') return !r.layout || !r.area || !r.direction;
  return filter === 'all' || r.tone === filter;
}
/** 切换筛选只改变可操作范围，已选集合跨楼层和筛选保留。 */
export function ManageSelection({
  apartmentId,
  units,
  add,
  name,
  pick,
  apply,
}: {
  apartmentId: string;
  units: Listing[];
  add: () => void;
  name: string;
  pick: (id: string) => void;
  apply: (ids: string[]) => void;
}) {
  const { can } = useScope();
  const [ids, select] = useState<string[]>([]);
  const [query, search] = useState('');
  const [filter, filterBy] = useState(filters[0].value);
  const visible = units
    .filter(
      (r) =>
        r.no.toLowerCase().includes(query.trim().toLowerCase()) &&
        matches(r, filter),
    )
    .map((r) => r.id);
  const hidden = ids.filter((id) => !visible.includes(id)).length;
  const single =
    ids.length === 1 ? units.find((r) => r.id === ids[0]) : undefined;
  const all = (keys: string[]) =>
    keys.length > 0 && keys.every((id) => ids.includes(id));
  const toggle = (keys: string[]) =>
    select(
      all(keys)
        ? ids.filter((id) => !keys.includes(id))
        : [...new Set([...ids, ...keys])],
    );
  if (!units.length)
    return (
      <>
        <h3>{name}</h3>
        <small>尚未录入房间</small>
        <DrawerFooter>
          <Button onClick={add}>新增房间</Button>
        </DrawerFooter>
      </>
    );
  const rent = single?.asking ?? single?.rent;
  return (
    <>
      <Flex align="center" justify="space-between">
        <h3>{name}</h3>
        <Button appearance="link" icon="Add" onClick={add}>
          新增房间
        </Button>
      </Flex>
      <div className="tw:flex tw:gap-sm">
        <SearchField
          className="tw:w-0 tw:flex-1"
          aria-label="搜索房号"
          placeholder="搜索房号"
          value={query}
          onChange={search}
        />
        <div className="tw:max-w-[45%]">
          <Choice
            label="筛选房间"
            value={filter}
            onChange={(next) => filterBy(next)}
            options={filters}
          />
        </div>
      </div>
      <RoomLegend />
      <div className="tw:flex tw:items-center tw:gap-2.5">
        <small className="tw:grow">{visible.length} 间</small>
        <Button
          appearance="link"
          className="tw:min-h-9"
          disabled={!visible.length}
          onClick={() => toggle(visible)}
        >
          {all(visible) ? '取消全选' : '全选'}
        </Button>
        <Button
          appearance="link"
          className="tw:min-h-9"
          onClick={() => select([])}
        >
          清空
        </Button>
      </div>
      <div className={clsx(styles.matrix, 'tw:min-h-0 tw:flex-1')}>
        {visible.length ? (
          <Matrix
            units={units}
            selection={{
              visibleIds: new Set(visible),
              selected: ids,
              onFloor: toggle,
            }}
            onPick={(r) => toggle([r.id])}
          />
        ) : (
          <Empty>没有符合条件的房间</Empty>
        )}
      </div>
      <DrawerFooter>
        {ids.length > 0 &&
          can(apartmentId, 'data:purge') &&
          (hidden ? (
            <small>取消筛选或移除筛选外的选择后可删除</small>
          ) : ids.length > maxRoomsPerDeletion ? (
            <small>一次最多删除 {maxRoomsPerDeletion} 间房</small>
          ) : (
            <DeleteRooms
              apartmentId={apartmentId}
              rooms={units.filter((r) => ids.includes(r.id))}
              done={() => select([])}
            />
          ))}
        <div className="tw:flex tw:items-center tw:gap-1.5">
          <div className="tw:grid tw:min-w-0 tw:grow tw:wrap-anywhere">
            <b>已选 {ids.length} 间</b>
            <small className="tw:text-micro">
              {!ids.length
                ? '点房号多选，点楼层整选'
                : single
                  ? single.no + ' · ' + (rent ? money(rent) : '待定价')
                  : hidden
                    ? '含 ' + hidden + ' 间筛选外房间'
                    : '可按需修改四项资料'}
            </small>
          </div>
          {single && (
            <Button
              appearance="link"
              className="tw:shrink-0"
              onClick={() => pick(single.id)}
            >
              详情
            </Button>
          )}
          <div className="tw:shrink-0">
            <Button disabled={!ids.length} onClick={() => apply(ids)}>
              批量设置
            </Button>
          </div>
        </div>
      </DrawerFooter>
    </>
  );
}
