import { useState } from 'react';
import * as B from '../../../src/components/business';
import * as U from '../../../src/components/ui';
import { ApartmentSummary } from '../../../src/pages/apartments/ApartmentSummary';
import { RoomOptions } from '../../../src/pages/rooms/RoomOptions';

const units: B.Unit[] = Array.from({ length: 12 }, (_, i) => {
  const floor = 3 - Math.floor(i / 4);
  const no = String(floor * 100 + (i % 4) + 1);
  const tone: B.Unit['tone'] =
    i % 4 === 0 ? 'vacant' : i === 6 ? 'repair' : 'occupied';
  return {
    id: no,
    no,
    floor,
    tone: no === '302' ? 'reserved' : tone,
    markers: no === '303' ? '将退房' : undefined,
  };
});
const pickerItems = units.map((unit, i) => ({
  id: unit.id,
  no: unit.no,
  floor: String(unit.floor),
  tone: unit.tone,
  markers: unit.markers,
  apartmentId: i < 6 ? 'demo' : 'demo2',
  apartment: i < 6 ? '青禾公寓' : '云庭公寓',
}));
const views = [
  { value: 'matrix', label: '矩阵点选' },
  { value: 'picker', label: '搜索选房' },
] as const;

/** 用共享选中集合比较矩阵、搜索选房和房号多选。 */
export default function RoomPatternDemo() {
  const [view, setView] = useState<'matrix' | 'picker'>('matrix');
  const [selected, setSelected] = useState(['301']);
  const allSelected = selected.join('、') || '暂无';

  function pick(id: string) {
    setSelected((current) => B.toggle(current, id));
  }
  function pickFloor(ids: string[]) {
    setSelected((current) => {
      const all = ids.length > 0 && ids.every((id) => current.includes(id));
      return all
        ? current.filter((id) => !ids.includes(id))
        : [...new Set([...current, ...ids])];
    });
  }

  return (
    <div className="pattern-capability-demo">
      <ApartmentSummary
        name="青禾公寓"
        status="OPERATING"
        floors={3}
        total={12}
        vacant={3}
        occupied={8}
      />
      <div className="pattern-room-toolbar">
        <U.Segments
          label="房态显示方式"
          items={views}
          value={view}
          onChange={(value) =>
            setView(value === 'picker' ? 'picker' : 'matrix')
          }
        />
        <div className="pattern-room-legend" aria-label="房态图例">
          <B.RoomStatusTag tone="occupied">在租</B.RoomStatusTag>
          <B.RoomStatusTag tone="vacant">空置</B.RoomStatusTag>
          <B.RoomStatusTag tone="repair">维修中</B.RoomStatusTag>
        </div>
      </div>
      <div className="pattern-room-stage">
        {view === 'matrix' ? (
          <B.Matrix
            units={units}
            onPick={(unit) => pick(unit.id)}
            selection={{ selected, onFloor: pickFloor }}
          />
        ) : (
          <B.Picker
            items={pickerItems}
            selected={selected}
            onSelect={pick}
            filterFloors
            placeholder="搜索公寓或房号"
          />
        )}
      </div>
      <div className="pattern-room-selection">
        <div>
          <strong role="status">
            已选 {selected.length} 间：{allSelected}
          </strong>
          <span>切换视图或搜索筛选后仍保留这些 ID。</span>
        </div>
        <div className="pattern-room-actions">
          <U.Button
            appearance="link"
            disabled={!selected.length}
            onClick={() => setSelected([])}
          >
            清空选择
          </U.Button>
          <div className="pattern-room-mini">
            <B.MiniMatrix units={units} />
            <small>MiniMatrix · 仅供概览</small>
          </div>
        </div>
      </div>
      {view === 'matrix' && (
        <div className="pattern-room-options">
          <span>同一份选中集合也能用文字按钮多选：</span>
          <RoomOptions
            rooms={units.map((unit) => ({ id: unit.id, roomNo: unit.no }))}
            selected={selected}
            onPick={(id) => pick(id)}
          />
        </div>
      )}
    </div>
  );
}
