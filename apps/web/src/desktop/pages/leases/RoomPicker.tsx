import { useMemo, useState } from 'react';
import { Empty, Radio, Space, Spin } from 'antd';
import type { RoomOptionDto } from '@rental-hub/api-client';
import { SegmentedFilter } from '../../components';
import { formatAmount } from '../../lib/format';

interface RoomPickerProps {
  /** 全部房间，仅 VACANT 会被列出 */
  rooms: RoomOptionDto[];
  loading?: boolean;
  /** 当前选中的房间 id（由 Form.Item 注入） */
  value?: string;
  /** 选中房间变化（由 Form.Item 注入） */
  onChange?: (roomId: string) => void;
}

interface ApartmentGroup {
  id: string;
  name: string;
  rooms: RoomOptionDto[];
}

/** 将空置房间按所属公寓分组，仅保留存在空置房的公寓。 */
function groupVacantRooms(rooms: RoomOptionDto[]): ApartmentGroup[] {
  const groups = new Map<string, ApartmentGroup>();
  for (const room of rooms) {
    if (room.status !== 'VACANT') continue;
    const id = room.apartmentId || 'other';
    const group = groups.get(id) ?? {
      id,
      name: room.apartmentName || '未分组公寓',
      rooms: [],
    };
    group.rooms.push(room);
    groups.set(id, group);
  }
  return [...groups.values()];
}

/** 公寓 → 房间二级选择器：先按公寓分段切换，再点选空置房间卡片。 */
export default function RoomPicker({
  rooms,
  loading,
  value,
  onChange,
}: RoomPickerProps) {
  const [browsingApartmentId, setBrowsingApartmentId] = useState<string | null>(
    null,
  );

  const groups = useMemo(() => groupVacantRooms(rooms), [rooms]);
  const selectedRoom = rooms.find((room) => room.id === value);
  // 手动浏览公寓优先，其次跟随已选房间，最后回退到第一个公寓
  const activeApartmentId =
    browsingApartmentId ?? selectedRoom?.apartmentId ?? groups[0]?.id ?? null;
  const activeRooms =
    groups.find((group) => group.id === activeApartmentId)?.rooms ?? [];

  if (loading) {
    return <Spin style={{ display: 'block', margin: '24px auto' }} />;
  }

  if (groups.length === 0) {
    return <Empty description="暂无空置房间" />;
  }

  /** 切换公寓：若当前选中房间不属于新公寓则清空选择。 */
  const handleApartmentChange = (apartmentId: string) => {
    setBrowsingApartmentId(apartmentId);
    if (selectedRoom && selectedRoom.apartmentId !== apartmentId) {
      onChange?.('');
    }
  };

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <SegmentedFilter
        value={activeApartmentId ?? ''}
        onChange={handleApartmentChange}
        items={groups.map((group) => ({
          key: group.id,
          label: group.name,
          count: group.rooms.length,
        }))}
      />
      <Radio.Group
        value={value}
        onChange={(event) => onChange?.(event.target.value as string)}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
          gap: 12,
          width: '100%',
        }}
      >
        {activeRooms.map((room) => (
          <Radio
            key={room.id}
            value={room.id}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              width: '100%',
              margin: 0,
              padding: '12px 14px',
              border: '1px solid var(--border)',
              borderRadius: 10,
              background: '#fff',
            }}
          >
            <div style={{ lineHeight: 1.5 }}>
              <div style={{ fontWeight: 700 }}>{room.roomNo}</div>
              <div className="ux-note">
                {room.floor != null ? `${room.floor}F` : ''}
                {room.area ? ` · ${room.area}㎡` : ''}
              </div>
              <div
                style={{
                  marginTop: 4,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatAmount(room.targetRent ?? 0)}
                <span className="ux-note"> /月</span>
              </div>
            </div>
          </Radio>
        ))}
      </Radio.Group>
    </Space>
  );
}
