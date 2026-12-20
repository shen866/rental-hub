import { ActionGrid } from '../ui/SummaryPanel';
import { Overview } from '../business/Overview';
import { ViewSwitch } from '../business/ViewSwitch';
import { useState, useCallback, type ReactNode } from 'react';
import Drawer, { DrawerHeader } from '../ui/Drawer';
import { Icon, iconLabels, type IconName } from '../ui/Icon';
import {
  Badge,
  Button,
  IconButton,
  Tag,
  tones,
  Steps,
  Field,
  Segments,
  Toggle,
  Empty,
  Footer,
  ListRow,
  Info,
} from '../ui/Controls';
import { Choice, Confirm, NumberPicker, Toast } from '../ui/Overlay';
import { DateField, shiftDay } from '../ui/DateField';
import {
  ApartmentCard,
  ApartmentSummary,
  BillCard,
  LeaseCard,
  PortfolioOption,
  PortfolioSwitch,
  Review,
} from '../business/Cards';
import { Matrix, Timeline, type Unit } from '../business/Housing';
import { Picker, leaseModes, roomModes } from '../business/Picker';
const today = '2026-12-19';
const names = [
  '成功',
  '警告',
  '错误',
  '信息',
  '中性',
  '在租',
  '空置',
  '预订',
  '待入住',
  '维修',
  '停用',
  '收入',
  '支出',
  '待收',
  '逾期',
  '已结清',
  '退款',
  '押金',
  '作废',
];
const colors = [
  ['p-green-500', 'occupied-fg', 'matrix-rent'],
  ['gray', 'blue', 'green', 'amber', 'red', 'purple', 'teal', 'indigo'],
  ['brand', 'assistant', 'dashboard', 'page', 'surface', 'divider'],
  ['text', 'secondary', 'placeholder', 'disabled', 'inverse', 'accent'],
  ['brand', 'hover', 'pressed', 'selected', 'focus', 'track'],
  ['apt', 'unit', 'prospect', 'lease', 'fin', 'team'],
  tones.slice(0, 5),
  tones.slice(5, 11),
  tones.slice(11),
  [
    'series-1',
    'series-2',
    'series-3',
    'series-4',
    'series-5',
    'series-6',
    'scale-1',
    'scale-2',
    'scale-3',
    'scale-4',
    'scale-5',
  ],
  ['mask', 'drop', 'banner'],
  [
    'button-fill',
    'button-hover',
    'button-down',
    'input-focus',
    'input-error',
    'pill-unread',
    'card-surface',
    'toast-surface',
    'dialog-mask',
    'flow-in',
    'flow-out',
    'bill-open',
  ],
];
/** 以浏览器实际解析值展示色板。 */
function Palette({ id }: { id: number }) {
  const [value, show] = useState('');
  const rows = colors[id].map((key) =>
    id === 1
      ? [0, 50, 100, 200, 300, 400, 500, 600, 800, 900].map(
          (stop) => 'p-' + key + '-' + stop,
        )
      : id >= 6 && id <= 8
        ? ['fg', 'solid', 'bg', 'border', 'on'].map((v) => key + '-' + v)
        : [key],
  );
  return (
    <div className="stage">
      {rows.map((row, i) => (
        <div key={row[0]} className="ramp">
          <small>{colors[id][i]}</small>
          {row.map((k) => (
            <button
              type="button"
              key={k}
              title={'--' + k}
              aria-label={'--' + k}
              aria-pressed={value.startsWith('--' + k + ' ')}
              style={{ background: 'var(--' + k + ')' }}
              onClick={(e) =>
                show(
                  '--' +
                    k +
                    ' · ' +
                    getComputedStyle(e.currentTarget).getPropertyValue(
                      '--' + k,
                    ),
                )
              }
            />
          ))}
        </div>
      ))}
      <output>{value || '点击色块查看变量和色值'}</output>
    </div>
  );
}
const periods = ['月付', '季付', '半年付', '年付'].map((v, i) => ({
  label: v,
  value: v,
  disabled: i === 3,
}));
const levels = Array.from({ length: 20 }, (_, i) => ({
  label: i + 1 + ' 层',
  value: String(i + 1),
}));
const steps = ['选择房间', '租客信息', '费用约定', '确认签约'];
const units: Unit[] = Array.from({ length: 200 }, (_, i) => {
  const floor = 10 - Math.floor(i / 20),
    no = String(floor * 100 + (i % 20) + 1);
  return { floor, no, id: no, tone: i % 7 === 6 ? 'vacant' : 'occupied' };
});
const candidates = units.slice(-48).map((r, i) => ({
  ...r,
  floor: String(r.floor),
  apartmentId: i < 24 ? 'a' : 'b',
  apartment: i < 24 ? '青禾里' : '云庭',
  person: '租客' + i,
  layout: i % 2 ? '一居' : '两居',
  direction: i % 3 ? '南' : '北',
  area: 20 + i,
  rent: 2000 + i * 10,
  checkout: i % 2 ? shiftDay(today, i % 12) : undefined,
  expires: shiftDay(today, i % 16),
}));
const tracks = ['青禾里', '云庭'].map((name, j) => ({
  id: name,
  name,
  rooms: units.slice(100 + j * 12, 112 + j * 12).map((r) => ({
    ...r,
    states: Array.from(
      { length: 105 },
      (_, i) =>
        (['occupied', 'vacant', 'planned', 'pending', 'repair'] as const)[
          (Math.floor(i / 5) + Number(r.id)) % 5
        ],
    ),
  })),
}));
const actions = [
  ['Charge', '登记收款'],
  ['Sign', '创建租约'],
  ['Meter', '水电抄表'],
  ['Tasks', '工单与退房'],
] as const;
const tabs = [
  ['App', '工作台'],
  ['Bill', '账单'],
  ['Recruit', '招租'],
  ['Home', '房源'],
  ['File', '租约'],
] as const;
const cases = [
  [
    '登记追缴',
    '¥300.00',
    [
      ['核销待追缴', '¥500.00'],
      ['追缴后余额', '¥200.00'],
    ],
    '',
    '确认登记追缴',
    false,
  ],
  [
    '登记追缴',
    '¥600.00',
    [['核销待追缴', '¥500.00']],
    '超过可追缴金额，请将金额改为 ¥500.00 或以下。',
    '确认登记追缴',
    true,
  ],
  [
    '退房结算',
    '收支两清',
    [
      ['应收费用', '¥2,400.00'],
      ['押金抵扣', '¥2,400.00'],
    ],
    '房间释放后，如无后续变动，可在交接结算单中作废并恢复租约。',
    '确认结算',
    false,
  ],
  [
    '安排带看',
    '12 月 19 日 15:00',
    [['已约时段', '15:00、16:30']],
    '该房间此时已有带看，请调整时间。',
    '保存安排',
    true,
  ],
] as const;
const modes = ['追缴', '超额', '结算', '带看'];
/** 每个场景独立保存选择和核对状态。 */
function BusinessSample({
  id,
  notify,
}: {
  id: number;
  notify: (s: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const [ids, setIds] = useState<string[]>([]);
  const [title, amount, rows, message, action, blocked] =
    cases[index] ?? cases[0];
  const labels = id === 58 ? modes : id === 59 ? roomModes : leaseModes;
  const mode = (id === 59 ? roomModes : leaseModes)[index];
  return (
    <>
      <Segments
        label="切换场景"
        items={labels}
        value={labels[index]}
        onChange={(v) => {
          setIndex(labels.findIndex((z) => z === v));
          setIds([]);
        }}
      />
      {id === 58 ? (
        <Review
          title={title + ' · 青禾里 201'}
          amount={amount}
          rows={rows}
          message={message}
          blocked={blocked}
          action={action}
          onConfirm={() => notify('已确认')}
        />
      ) : (
        <>
          <Picker
            mode={mode}
            today={today}
            items={candidates}
            selected={ids}
            onSelect={setIds}
          />
          <output>
            {ids.length
              ? '已选 ' + ids.join('、')
              : '请选择' + (id === 59 ? '房间' : '租约')}
          </output>
        </>
      )}
    </>
  );
}
/** 单层滚动区，高频操作与分组标题交接。 */
function Rail({ grouped = false }: { grouped?: boolean }) {
  const [size, set] = useState(grouped ? '长列表' : '短列表');
  const [query, search] = useState('');
  return (
    <>
      {!grouped && (
        <Segments
          label="列表长度"
          items={['短列表', '长列表']}
          value={size}
          onChange={set}
        />
      )}
      <div className="stickyDemo">
        <div className="pinTools">
          <input
            type="search"
            placeholder="搜索房号"
            aria-label="搜索房号"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              e.target.closest('.stickyDemo')?.scrollTo(0, 0);
            }}
          />
        </div>
        {(grouped ? ['带看', '预订'] : ['抄表记录']).map((label, j) => (
          <section className="stickyGroup" key={label}>
            <div className="groupBar">{label}</div>
            {Array.from({ length: size === '短列表' ? 3 : 24 }, (_, i) =>
              String(301 + j * 100 + i),
            )
              .filter((v) => v.includes(query))
              .map((v) => (
                <Info key={v} label={v}>
                  青禾里
                </Info>
              ))}
          </section>
        ))}
      </div>
    </>
  );
}
/** 样本使用固定经营日，业务回调只改变演示状态。 */
export function Sample({ id }: { id: number }) {
  const [message, notify] = useState('');
  const [kind, tone] = useState<'info' | 'error' | 'success'>('success');
  const dismiss = useCallback(() => notify(''), []);
  const [open, show] = useState('');
  const close = () => show('');
  const [text, set] = useState('');
  const [checked, toggle] = useState(true);
  const [step, move] = useState(0);
  const [date, choose] = useState('2026-12-25');
  const [time, schedule] = useState('2026-12-25T14:00');
  const [selection, select] = useState<string[]>([]);
  const [sent, send] = useState(false),
    [paid, pay] = useState(false);
  const [scope, switchTo] = useState('全部公寓');
  const detail = () => show('公寓详情');
  const buttons = actions.map(([icon, label], i) => ({
    icon,
    label,
    count: [7, 4, 5, 5][i],
    onClick: () => notify(label),
  }));
  const grid = <ActionGrid items={buttons.slice(0, 3)} />;
  const summary = (
    <ApartmentSummary
      place="南湖路 18 号"
      floors={10}
      total={200}
      vacant={28}
    />
  );
  const building = (
    <ApartmentCard
      title="青禾里"
      address="南湖路 18 号"
      status="在营"
      occupied={172}
      total={200}
      vacant={28}
      preview={<Matrix units={units} />}
      onOpen={detail}
      onRooms={() => show('房间速览')}
    />
  );
  const dateField = (
    <DateField
      name="date"
      label="入住日期"
      today={today}
      value={date}
      onChange={choose}
      min={today}
      max="2027-12-31"
    />
  );
  const portfolio = (
    <PortfolioSwitch name={scope} onClick={() => show('切换公寓组合')} />
  );
  const matrix = (
    <Matrix
      units={units.slice(-60)}
      onPick={(u) => notify(u.no)}
      selected={selection}
      onFloor={(ids) =>
        select(
          ids.every((i) => selection.includes(i))
            ? selection.filter((i) => !ids.includes(i))
            : [...new Set([...selection, ...ids])],
        )
      }
    />
  );
  let sample: ReactNode;
  if (id < 12) return <Palette id={id} />;
  if (id >= 14 && id <= 20) {
    const [a, b] = [
      [0, 6],
      [6, 16],
      [16, 29],
      [29, 43],
      [0, 6],
      [58, 68],
      [43, 58],
    ][id - 14];
    const icons: [IconName, string][] = Object.entries(iconLabels).slice(
      a,
      b,
    ) as [IconName, string][];
    if (id === 14) icons.unshift(['Tiles', '全部功能'], ['Grid', '房间速览']);
    return (
      <div className="stage">
        <div className="iconLibrary">
          {icons.map(([name, label], i) => (
            <div
              key={name}
              style={
                id === 18 ? { color: 'var(--' + colors[5][i] + ')' } : undefined
              }
            >
              <Icon name={name} />
              <small>{label}</small>
            </div>
          ))}
        </div>
      </div>
    );
  }
  switch (id) {
    case 12:
      sample = (
        <div className="stage">
          <h1>工作台</h1>
          <h2>公寓</h2>
          <h3>青禾里 · 1006</h3>
          <p>本月应收 ¥2,950.00</p>
          <small>2026 年 12 月 · 租金账单</small>
        </div>
      );
      break;
    case 13:
      sample = (
        <div className="stage">
          <div className="measure">
            {[4, 8, 12, 16, 20].map((n) => (
              <span key={n}>
                <i style={{ width: n }} />
                {n}
              </span>
            ))}
          </div>
          <div className="lineup">
            {[6, 11, 16, 24].map((n) => (
              <span
                key={n}
                style={{
                  borderRadius: n,
                  padding: 16,
                  background: 'var(--tint)',
                }}
              >
                {n}
              </span>
            ))}
          </div>
        </div>
      );
      break;
    case 21:
      sample = (
        <div className="stage">
          <div className="lineup">
            <Button onClick={detail}>确认</Button>
            <Button variant="soft" onClick={detail}>
              稍后添加
            </Button>
            <Button variant="link" onClick={detail}>
              管理组合
            </Button>
          </div>
          <div className="lineup">
            <Button icon="Add" onClick={detail}>
              新建公寓
            </Button>
            <Button icon="Add" variant="soft" onClick={detail}>
              新增房间
            </Button>
            <Button icon="Sign" variant="link" onClick={detail}>
              直接签约
            </Button>
          </div>
        </div>
      );
      break;
    case 22:
      sample = (
        <div className="lineup">
          <IconButton label="全部功能" icon="Tiles" onClick={detail} />
          <IconButton
            label="返回"
            variant="round"
            icon="Left"
            onClick={detail}
          />
          <IconButton
            label="关闭"
            variant="round"
            icon="Close"
            size={18}
            onClick={detail}
          />
          <IconButton
            label="发送"
            variant="outlinedIcon"
            icon="Send"
            onClick={detail}
          />
          <IconButton
            label="收款"
            variant="primary"
            icon="Charge"
            onClick={detail}
          />
        </div>
      );
      break;
    case 23:
      sample = (
        <div className="lineup">
          {['', 'demoHover', 'demoPress', 'demoFocus', 'disabled'].map(
            (state, i) => (
              <button
                key={state}
                className={'primary ' + state}
                disabled={i === 4}
                onClick={() => notify('已保存')}
              >
                保存
              </button>
            ),
          )}
        </div>
      );
      break;
    case 24:
      sample = (
        <div className="lineup">
          {tones.map((v, i) => (
            <Tag key={v} tone={v}>
              {names[i]}
            </Tag>
          ))}
        </div>
      );
      break;
    case 25:
      sample = (
        <>
          <div className="lineup">
            {[0, 3, 26, 120].map((n) => (
              <span className="qi" key={n}>
                <Icon name="Bell" />
                <Badge count={n} />
              </span>
            ))}
          </div>
          <ActionGrid items={buttons} quick />
        </>
      );
      break;
    case 26:
      sample = (
        <>
          <div className="stage">
            <header>
              <h1>{tabs[step][1]}</h1>
              <button
                className="aiBtn"
                aria-label="小栖AI"
                onClick={() => notify('小栖 AI')}
              >
                <i className="bot" />
              </button>
              <div className="grow" />
              {portfolio}
              <IconButton icon="Tiles" label="全部功能" onClick={detail} />
              <IconButton
                icon="UserCircle"
                size={26}
                label="个人账号"
                onClick={detail}
              />
            </header>
          </div>
          <div className="tabDemo">
            {tabs.map(([name, label], i) => (
              <button
                key={name}
                className={step === i ? 'active' : ''}
                onClick={() => move(i)}
              >
                <Icon name={name} size={23} />
                {label}
              </button>
            ))}
          </div>
        </>
      );
      break;
    case 27:
      sample = (
        <div className="stage">
          <Segments
            label="房态"
            items={['全部', '在租', '空置']}
            value={text || '全部'}
            onChange={set}
          />
          <div className="between">
            <b>{['房间速览', '房源日历', '房间列表'][step]}</b>
            <ViewSwitch index={step} onSelect={move} />
          </div>
        </div>
      );
      break;
    case 28:
      sample = (
        <div className="stage">
          <input
            type="search"
            aria-label="搜索示例房号"
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          <Toggle label="只看未收" checked={checked} onChange={toggle} />
          {['301', '302', '303']
            .filter((n, i) => n.includes(text) && (!checked || i !== 1))
            .join('、') || '没有匹配的房间'}
        </div>
      );
      break;
    case 29:
      sample = (
        <div className="stage fields">
          <Field label="房间号" placeholder="例如 301" />
          <Field label="联系人" defaultValue="陈悦" />
          <Field label="所属公寓" defaultValue="青禾里" disabled />
          <Field
            label="挂牌月租（元）"
            type="number"
            value={text}
            onChange={(e) => set(e.target.value)}
            error={Number(text) < 0 ? '挂牌月租不能小于零' : undefined}
          />
        </div>
      );
      break;
    case 30:
      sample = (
        <div className="stage fields">
          <Choice
            label="朝向"
            options={['南', '北'].map((v) => ({ label: v, value: v }))}
            value={text}
            onChange={set}
          />
          {dateField}
          <label>
            备注
            <textarea rows={2} defaultValue="入住前确认水电读数" />
          </label>
        </div>
      );
      break;
    case 31:
      sample = (
        <div className="stage">
          <Choice
            label="租金支付周期"
            options={periods}
            value={text || '季付'}
            onChange={set}
          />
          <Choice
            label="所在楼层"
            options={levels}
            value={String(step + 1)}
            onChange={(v) => move(Number(v) - 1)}
          />
        </div>
      );
      break;
    case 32:
      sample = dateField;
      break;
    case 33:
      sample = (
        <DateField
          label="带看时间"
          name="schedule"
          withTime
          today={today}
          value={time}
          onChange={schedule}
          min={today + 'T08:30'}
        />
      );
      break;
    case 34:
      sample = (
        <div className="stage fields">
          <Field
            label="修改挂牌月租"
            type="checkbox"
            checked={checked}
            onChange={(e) => toggle(e.target.checked)}
          />
          <Field type="checkbox" label="修改户型" />
          <Field type="checkbox" label="沿用已签租约" disabled />
          <Button variant="soft" onClick={() => show('选择编号')}>
            选择编号 {selection.join('、')}
          </Button>
        </div>
      );
      break;
    case 35:
      sample = (
        <div className="stage">
          <Steps labels={steps} current={step} />
          <b>{steps[step]}</b>
          <div className="between">
            <Button
              variant="link"
              disabled={!step}
              onClick={() => move(step - 1)}
            >
              上一步
            </Button>
            <Button onClick={() => move((step + 1) % 4)}>
              {step === 3 ? '重新演示' : '下一步'}
            </Button>
          </div>
        </div>
      );
      break;
    case 36:
      sample = (
        <div className="card">
          公寓信息<div className="card">青禾里</div>
        </div>
      );
      break;
    case 37:
      sample = (
        <div className="stage">
          <div className="apartments">
            {['青禾里', '云庭'].map((v) => (
              <div key={v} className="building card between">
                {v}
                <small>在营</small>
              </div>
            ))}
          </div>
        </div>
      );
      break;
    case 38:
      sample = grid;
      break;
    case 39:
      sample = (
        <Overview
          metrics={['空置房间', '待收金额', '近期到期'].map((label, i) => ({
            label,
            value: ['32 间', '¥17,250', '5 份'][i],
            onClick: detail,
          }))}
          onTasks={detail}
        />
      );
      break;
    case 40:
      sample = (
        <div className="apartments">
          {building}
          <ApartmentCard
            title="云庭"
            address="东街 6 号"
            status="在营"
            occupied={8}
            total={12}
            vacant={4}
            preview={
              <Matrix
                units={units.filter((u) => Number(u.no) % 100 < 5).slice(-12)}
              />
            }
            onOpen={detail}
            onRooms={() => show('房间速览')}
          />
        </div>
      );
      break;
    case 41:
      sample = (
        <>
          <BillCard
            title="青禾里 · 1006"
            detail="王宁 · 12 月账单"
            amount="¥2,950.00"
            sent={sent}
            paid={paid}
            onSend={() => send(true)}
            onCollect={() => pay(true)}
          />
          <Button
            variant="link"
            onClick={() => {
              pay(false);
              send(false);
            }}
          >
            恢复账单示例
          </Button>
        </>
      );
      break;
    case 42:
      sample = ['待带看', '已预订', '履约中', '即将到期'].map((label, i) => (
        <LeaseCard
          key={label}
          title={'青禾里 · ' + (303 + i)}
          person="吴晴"
          term={i < 2 ? '2026-12-19 15:00' : '2026-10-01 至 2027-02-09'}
          rent="¥2,300"
          tag={
            <Tag
              tone={
                (['arrival', 'reserved', 'occupied', 'warning'] as const)[i]
              }
            >
              {label}
            </Tag>
          }
          onClick={detail}
        />
      ));
      break;
    case 43:
      sample = (
        <div className="stage">
          <div>
            <ListRow
              title="公寓详情"
              icon="Building"
              description="查看公寓和房间信息"
              tail="200 间"
              onClick={detail}
            />
            <ListRow
              title="拿房合同"
              icon="Landlord"
              description="2028 年 10 月到期"
              onClick={detail}
            />
          </div>
          <Info label="挂牌月租">¥2,600.00</Info>
          <Info label="面积">32 m²</Info>
        </div>
      );
      break;
    case 44:
      sample = (
        <>
          {summary}
          {grid}
        </>
      );
      break;
    case 45:
      sample = (
        <div className="stickyGroup">
          <div className="between groupBar">
            <h3>青禾里</h3>
            <small>60 间</small>
          </div>
          {matrix}
        </div>
      );
      break;
    case 46:
    case 55:
      sample = (
        <Timeline
          start={shiftDay(today, -43)}
          days={105}
          today={today}
          groups={id === 46 ? tracks.slice(0, 1) : tracks}
          onPick={(n, d) => notify(n + ' · ' + d)}
        />
      );
      break;
    case 47:
      sample = (
        <div className="stage">
          <div className="sheet">
            <DrawerHeader title="编辑房间" onClose={() => notify('关闭')} />
            <div className="stack inset">
              <Field
                label="房间号"
                value={text}
                onChange={(e) => set(e.target.value)}
              />
              <Footer error={!text ? '请填写房间号' : undefined}>
                <Button disabled={!text} onClick={() => notify('已保存')}>
                  保存
                </Button>
              </Footer>
            </div>
          </div>
        </div>
      );
      break;
    case 49:
    case 50:
    case 56:
      sample = (
        <div className="lineup">
          <Button
            variant="soft"
            onClick={() => show(id === 56 ? '抄表记录' : '公寓详情')}
          >
            {id === 56 ? '打开抄表记录抽屉' : '打开详情抽屉'}
          </Button>
          <Button onClick={() => show('确认')}>预览批量确认</Button>
        </div>
      );
      break;
    case 48:
      sample = (
        <>
          <Button variant="soft" onClick={() => show('确认')}>
            查看确认框
          </Button>
          {dateField}
        </>
      );
      break;
    case 51:
      sample = (
        <>
          <div className="note">挂牌租金不会改变已签租约的价格。</div>
          <Empty>暂无房间，可在房间管理中新增。</Empty>
          <Button variant="soft" icon="Add" onClick={() => show('编辑房间')}>
            新增房间
          </Button>
        </>
      );
      break;
    case 52:
      sample = (
        <div className="lineup">
          {(['success', 'info', 'error'] as const).map((k, i) => (
            <Button
              key={k}
              variant="soft"
              onClick={() => {
                tone(k);
                notify(
                  ['房间资料已保存', '请选择要设置的房间', '房间编号已存在'][i],
                );
              }}
            >
              {['成功', '信息', '错误'][i]}
            </Button>
          ))}
        </div>
      );
      break;
    case 53:
    case 54:
      sample = <Rail grouped={id === 54} />;
      break;
    case 57:
      sample = (
        <div className="between">
          <b>工作台</b>
          {portfolio}
        </div>
      );
      break;
    default:
      sample = <BusinessSample id={id} notify={notify} />;
  }
  return (
    <>
      {sample}
      {open === '确认' ? (
        <Confirm
          title="确认修改 6 间房？"
          subject="青禾里 · 301 至 306"
          action="确认修改"
          onClose={close}
          onConfirm={() => {
            close();
            notify('已确认');
          }}
        >
          挂牌月租 ¥2,600
        </Confirm>
      ) : open === '选择编号' ? (
        <NumberPicker
          title="选择编号"
          items={['101', '102', '103', '104', '105']}
          unavailable={['103']}
          value={selection}
          close={close}
          save={select}
        />
      ) : (
        open && (
          <Drawer
            title={open}
            onClose={close}
            grouped={open !== '编辑房间'}
            onBack={open === '编辑房间' && id !== 51 ? detail : undefined}
          >
            {open === '切换公寓组合' ? (
              ['全部公寓', '城南组'].map((title, i) => (
                <PortfolioOption
                  key={title}
                  title={title}
                  summary="2 栋 · 212 间房"
                  names={['青禾里', '云庭']}
                  active={scope === title}
                  all={!i}
                  onClick={() => {
                    switchTo(title);
                    close();
                  }}
                />
              ))
            ) : open === '房间速览' ? (
              matrix
            ) : open === '抄表记录' ? (
              <Rail grouped />
            ) : open === '编辑房间' ? (
              <>
                <Field
                  label="房间号"
                  value={text}
                  onChange={(e) => set(e.target.value)}
                />
                <Footer error={!text ? '请填写房间号' : undefined}>
                  <Button disabled={!text} onClick={close}>
                    保存
                  </Button>
                </Footer>
              </>
            ) : (
              <>
                {summary}
                <ListRow
                  icon="EditS"
                  title="编辑房间"
                  onClick={() => show('编辑房间')}
                />
                {grid}
              </>
            )}
          </Drawer>
        )
      )}
      {message && <Toast kind={kind} message={message} onDismiss={dismiss} />}
    </>
  );
}
