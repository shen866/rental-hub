import { RangeField } from '../ui/Structure';
import { useRef, useState } from 'react';
import { Icon } from '../ui/Icon';
import { Choice, Modal } from '../ui/Overlay';
import { Button, Empty } from '../ui/Controls';
import { shiftDay } from '../ui/DateField';

export const roomModes = [
  '带看',
  '报修',
  '预订',
  '签约',
  '换房',
  '抄表',
  '批量抄表',
] as const;
export const leaseModes = ['临时收费', '退房结算'] as const;
type Mode = (typeof roomModes)[number] | (typeof leaseModes)[number];
export type Candidate = {
  id: string;
  no: string;
  apartmentId: string;
  apartment: string;
  floor: string;
  planned?: boolean;
  person?: string;
  checkout?: string;
  expires?: string;
  rent?: number;
  area?: number;
  layout?: string;
  direction?: string;
};
const attrs = ['floor', 'layout', 'direction'] as const;
const measures = ['rent', 'area'] as const;
const availability = ['全部', '可出租', '即将退租'] as const;
const ranges = ['全部', '今天', '明天', '近7天'] as const;
export const initial = {
  status: '全部',
  floor: [] as string[],
  layout: [] as string[],
  direction: [] as string[],
  area: ['', ''],
  rent: ['', ''],
};
export type Criteria = typeof initial;
function release(r: Candidate, today: string) {
  if (r.checkout) return r.checkout.slice(5) + ' 退房';
  if (r.planned) return '即将退租';
  if (r.expires && r.expires >= today && r.expires <= shiftDay(today, 6))
    return r.expires.slice(5) + ' 到期';
  return '';
}
/** 同一属性可任选，不同属性同时满足。缺失的面积或月租不参与区间匹配。 */
function matches(r: Candidate, c: Criteria, today: string) {
  if (
    c.status !== '全部' &&
    c.status !== (release(r, today) ? '即将退租' : '可出租')
  )
    return false;
  if (attrs.some((key) => c[key].length && !c[key].includes(r[key] ?? '')))
    return false;
  return measures.every((key) => {
    const [low, high] = c[key];
    const n = r[key];
    return (
      (!low && !high) ||
      (n != null && (!low || n >= Number(low)) && (!high || n <= Number(high)))
    );
  });
}
function toggle(values: string[], value: string) {
  return values.includes(value)
    ? values.filter((v) => v !== value)
    : [...values, value];
}
/** 筛选条件在确认前只保存在当前面板。 */
export function ViewingFilter({
  criteria,
  items,
  apply,
  close,
}: {
  criteria: Criteria;
  items: Candidate[];
  apply: (v: Criteria) => void;
  close: () => void;
}) {
  const [draft, set] = useState(criteria);
  const invalid = measures.some(
    (k) => draft[k].every(Boolean) && Number(draft[k][0]) > Number(draft[k][1]),
  );
  return (
    <Modal kind="sheet intentPanel" label="带看筛选" onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) {
            apply(draft);
            close();
          }
        }}
      >
        <div className="sheetHead between">
          <Button variant="link" onClick={close}>
            取消
          </Button>
          <h2>带看筛选</h2>
        </div>
        <div className="intentContent">
          <div className="intentChoices">
            {availability.map((v) => (
              <button
                type="button"
                key={v}
                aria-pressed={draft.status === v}
                onClick={() => set({ ...draft, status: v })}
              >
                {v}
              </button>
            ))}
          </div>
          {attrs.map(
            (key, i) =>
              items.some((r) => r[key]) && (
                <section key={key}>
                  <h3>{['楼层', '户型', '朝向'][i]}</h3>
                  <div className="intentChoices">
                    {Array.from(new Set(items.map((r) => r[key]))).map(
                      (v) =>
                        v && (
                          <button
                            key={v}
                            type="button"
                            aria-pressed={draft[key].includes(v)}
                            onClick={() =>
                              set({ ...draft, [key]: toggle(draft[key], v) })
                            }
                          >
                            {v}
                          </button>
                        ),
                    )}
                  </div>
                </section>
              ),
          )}
          {measures.map((key, i) => {
            if (!items.some((r) => r[key] != null)) return null;
            const label = i ? '面积（㎡）' : '月租（元）';
            return (
              <RangeField
                key={key}
                label={label}
                value={draft[key]}
                onChange={(v) => set({ ...draft, [key]: v })}
              />
            );
          })}
        </div>
        <div className="intentActions">
          <Button variant="soft" onClick={() => set(initial)}>
            重置
          </Button>
          <Button type="submit" disabled={invalid}>
            确认筛选
          </Button>
        </div>
      </form>
    </Modal>
  );
}
type PickerProps = {
  mode: Mode;
  disabled?: boolean;
  initialQuery?: string;
  singleApartment?: boolean;
  items: Candidate[];
  today: string;
  selected: string[];
  onSelect: (ids: string[]) => void;
};
/** 场景切换时清空局部搜索与筛选，候选资格由业务模块按权限提供。 */
export function Picker(props: PickerProps) {
  return <PickerBody key={props.mode} {...props} />;
}
/** 只按稳定 ID 选中，筛选和重排不改变已选对象。 */
function PickerBody({
  initialQuery,
  disabled,
  singleApartment,
  mode,
  items,
  today,
  selected,
  onSelect,
}: PickerProps) {
  const [query, search] = useState(initialQuery ?? '');
  const [apt, choose] = useState('');
  const [floor, setFloor] = useState('');
  const [range, setRange] = useState(0);
  const [criteria, set] = useState(initial);
  const [open, show] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const visit = mode === '带看',
    checkout = mode === '退房结算',
    lease = checkout || mode === '临时收费';
  const rent = ['预订', '签约', '换房'].includes(mode);
  const apartments = new Map(items.map((r) => [r.apartmentId, r.apartment]));
  const scoped = items.filter((r) => !apt || r.apartmentId === apt);
  const filtered = scoped
    .filter((r) => {
      if (
        !(r.apartment + r.no + (lease ? (r.person ?? '') : '')).includes(
          query.trim(),
        ) ||
        (floor && floor !== r.floor)
      )
        return false;
      if (checkout && range) {
        const date = r.checkout ?? r.expires;
        return (
          !!date &&
          (range === 3
            ? date >= today && date <= shiftDay(today, 6)
            : date === shiftDay(today, range - 1))
        );
      }
      return !visit || matches(r, criteria, today);
    })
    .sort(
      (a, b) =>
        Number(b.floor) - Number(a.floor) ||
        a.no.localeCompare(b.no, 'zh', { numeric: true }),
    );
  const placeholder = lease ? '租客、公寓或房号' : '公寓或房号';
  function reset() {
    body.current?.scrollTo(0, 0);
  }
  function cell(r: Candidate) {
    const active = selected.includes(r.id);
    const hint = release(r, today);
    return (
      <button
        type="button"
        key={r.id}
        className={[
          lease ? 'leaseOption' : '',
          visit ? (hint ? 'planned' : 'free') : '',
          active ? 'chosen' : '',
        ].join(' ')}
        disabled={disabled}
        aria-pressed={active}
        onClick={() =>
          onSelect(mode === '批量抄表' ? toggle(selected, r.id) : [r.id])
        }
      >
        <b>{r.no}</b>
        {lease && <small>{r.person}</small>}
        {checkout && <small>退房 {r.checkout ?? r.expires ?? '未定'}</small>}
        {(rent || visit) && (!singleApartment || r.rent != null) && (
          <small>{r.rent == null ? '未定价' : '¥' + r.rent}</small>
        )}
        {visit && hint && <span>{hint}</span>}
      </button>
    );
  }
  return (
    <div className={singleApartment ? 'taskPicker scopedPicker' : 'taskPicker'}>
      <div className="signFilters">
        <input
          type="search"
          placeholder={placeholder}
          aria-label={'搜索' + placeholder}
          value={query}
          onChange={(e) => {
            search(e.target.value);
            reset();
          }}
        />
        {!singleApartment && (
          <Choice
            label="筛选公寓"
            options={[
              { value: '', label: '全部公寓' },
              ...Array.from(apartments, ([value, label]) => ({ value, label })),
            ]}
            value={apt}
            onChange={(v) => {
              choose(v);
              setFloor('');
              reset();
            }}
          />
        )}
        {rent && (
          <Choice
            label="筛选楼层"
            value={floor}
            onChange={(v) => {
              setFloor(v);
              reset();
            }}
            options={[
              { value: '', label: '全部楼层' },
              ...Array.from(new Set(scoped.map((r) => r.floor)), (value) => ({
                value,
                label: value + ' 层',
              })),
            ]}
          />
        )}
        {visit && (
          <button
            type="button"
            className="intentTrigger"
            aria-haspopup="dialog"
            onClick={() => show(true)}
          >
            <Icon name="Manage" size={17} />
            筛选
          </button>
        )}
        {checkout && (
          <div className="filterChips checkoutRange">
            {ranges.map((v, i) => (
              <button
                key={v}
                type="button"
                aria-pressed={range === i}
                onClick={() => {
                  setRange(i);
                  reset();
                }}
              >
                {v}
              </button>
            ))}
          </div>
        )}
      </div>
      {visit && singleApartment && (
        <div className="line availability">
          <b>可出租 {filtered.filter((r) => !release(r, today)).length}</b>
          <b>即将退租 {filtered.filter((r) => release(r, today)).length}</b>
        </div>
      )}
      <div className="signFloors" ref={body}>
        {!filtered.length && (
          <Empty>没有符合条件的{lease ? '租约' : '房间'}</Empty>
        )}
        {Array.from(
          Map.groupBy(filtered, (r) => r.apartmentId),
          ([id, rows]) => {
            const groups = Array.from(Map.groupBy(rows, (r) => r.floor));
            if (visit)
              return (
                <section key={id} className="stickyGroup">
                  <div className="between groupBar">
                    <h3>{rows[0].apartment}</h3>
                    <small>{rows.length} 间</small>
                  </div>
                  <RentalMatrix groups={groups} cell={cell} />
                </section>
              );
            return groups.map(([f, units]) => (
              <section key={id + '-' + f} className="stickyGroup">
                <div className="between groupBar">
                  <b>
                    {rows[0].apartment}
                    {f && ' · ' + f + ' 层'}
                  </b>
                  <small>
                    {units.length} {lease ? '份' : '间'}
                  </small>
                </div>
                <div className="signRooms">{units.map(cell)}</div>
              </section>
            ));
          },
        )}
      </div>
      {open && (
        <ViewingFilter
          criteria={criteria}
          items={scoped}
          apply={(v) => {
            set(v);
            reset();
          }}
          close={() => show(false)}
        />
      )}
    </div>
  );
}

export function RentalMatrix({
  groups,
  cell,
}: {
  groups: [string, Candidate[]][];
  cell: (room: Candidate) => React.ReactNode;
}) {
  return (
    <div className="card pad walkGrid">
      {groups.map(([f, units]) => (
        <div className="walkFloor" key={f}>
          <small>{f}F</small>
          <div>{units.map(cell)}</div>
        </div>
      ))}
    </div>
  );
}
