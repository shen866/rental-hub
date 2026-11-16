import { Empty } from 'antd-mobile';
import { SearchBar, Selector } from '../../components/FieldControls';
import { useState } from 'react';
import type { RoomOptionDto } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';

/** 按公寓分组筛选房间，避免大量房间重复展示公寓名称。 */
function groupAvailableRooms(rooms: RoomOptionDto[], keyword: string) {
  const groups = new Map<string, { name: string; rooms: RoomOptionDto[] }>();
  const search = keyword.trim().toLocaleLowerCase();
  for (const room of rooms) {
    if (
      !`${room.apartmentName} ${room.roomNo}`
        .toLocaleLowerCase()
        .includes(search)
    )
      continue;
    const group = groups.get(room.apartmentId) ?? {
      name: room.apartmentName,
      rooms: [],
    };
    group.rooms.push(room);
    groups.set(room.apartmentId, group);
  }
  return [...groups.entries()];
}

/** 密集房间网格提供房号搜索和签约入口，适合包含上百间房的公寓。 */
export default function RoomSelectionGrid({
  rooms,
  onSelect,
}: {
  rooms: RoomOptionDto[];
  onSelect: (id: string) => void;
}) {
  const [view, setView] = useState<'compact' | 'expanded'>('compact');
  const [keyword, setKeyword] = useState('');
  const groups = groupAvailableRooms(rooms, keyword);
  return (
    <div className="room-selection">
      <SearchBar
        placeholder="搜索公寓或房号"
        value={keyword}
        onChange={setKeyword}
      />
      <Selector
        className="room-selection-view"
        aria-label="房间卡片视图"
        value={[view]}
        options={[
          { label: '小卡片', value: 'compact' },
          { label: '大卡片', value: 'expanded' },
        ]}
        onChange={(values) => {
          if (values[0]) setView(values[0]);
        }}
      />
      {groups.map(([id, group]) => (
        <section
          className="room-selection-group"
          key={id}
          aria-label={group.name}
        >
          <div className="room-selection-heading">
            <h3>{group.name}</h3>
            <span>{group.rooms.length} 间</span>
          </div>
          <div
            className={`room-selection-grid${view === 'expanded' ? ' is-expanded' : ''}`}
          >
            {group.rooms.map((room) => (
              <button
                type="button"
                className="room-selection-cell"
                key={room.id}
                aria-label={`为${room.apartmentName} ${room.roomNo}签约`}
                title={`${room.roomNo} · 目标租金 ${formatMoney(room.targetRent)}`}
                onClick={() => onSelect(room.id)}
              >
                <strong>{room.roomNo}</strong>
                <span>{formatMoney(room.targetRent)}</span>
                {view === 'expanded' && (
                  <>
                    <span>
                      楼层：{room.floor == null ? '未填写' : `${room.floor} 层`}
                    </span>
                    <span>
                      面积：{room.area == null ? '未填写' : `${room.area} ㎡`}
                    </span>
                    <span>{room.isRenovating ? '装修中' : '空置'}</span>
                  </>
                )}
              </button>
            ))}
          </div>
        </section>
      ))}
      {!groups.length && <Empty description="没有匹配的房间" />}
    </div>
  );
}
