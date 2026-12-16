/** 智能迁入复核。仅提交当前操作，成功后用服务端重新校验的批次替换预览。 */
import { useState } from 'react';
import { Button, Dialog, Toast, SwipeAction } from 'antd-mobile';
import {
  migrationSheets,
  useMigrationImportsControllerReviewSmart,
  type SmartReviewDto,
  type SmartRegionDto,
  type SmartActionDto,
  type SmartFieldDto,
  type SmartRecordDto,
  type SourceCellDto,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import SmartGrid from './SmartGrid';
import styles from './SmartReview.module.css';

type Action = Omit<SmartActionDto, 'digest' | 'updatedAt'>;
type Save = (action: Action) => void;
const actions = 'flex flex-wrap gap-2 items-center';
const labels: Record<string, string> = {
  auto_accepted: '自动采用',
  user_confirmed: '已确认',
  review_required: '待确认',
  excluded: '已排除',
  blocked: '阻断',
  unresolved: '未解释',
  header: '表头',
  structure: '结构',
};

/** 划区按完整矩形保存。缩小后可新增余下区域，删除相邻区后可扩展合并。 */
function RegionEditor({
  region,
  save,
}: {
  region?: SmartRegionDto;
  save: Save;
}) {
  const [label, setLabel] = useState('');
  const [range, setRange] = useState(region?.range ?? '');
  const [target, setTarget] = useState(region?.target ?? '');
  const [layout, setLayout] = useState<Action['layout']>(
    region?.layout === 'combined' ||
      region?.layout === 'repeat' ||
      region?.layout === 'unpivot'
      ? region.layout
      : region?.layout === 'form'
        ? 'form'
        : region?.layout === 'column'
          ? 'column'
          : 'row',
  );
  const [header, setHeader] = useState(region?.header ?? 1);
  const [start, setStart] = useState(region?.start ?? header + 1);
  return (
    <section className="grid gap-3">
      <h2>
        {region
          ? '核对区域 · ' + region.records.length + ' 条记录'
          : '新增区域'}
      </h2>
      {region?.plan && (
        <p className="supporting-text">解析依据 · {region.plan}</p>
      )}
      {region?.needsApproval && (
        <Button size="small" onClick={() => save({ action: 'acceptPlan' })}>
          确认当前解析方案
        </Button>
      )}
      {region?.issue && <p role="alert">{region.issue}</p>}
      <div className="grid gap-2 sm:grid-cols-3">
        <label>
          区域范围
          <input
            value={range}
            placeholder="A1:D8"
            onChange={(e) => setRange(e.target.value.toUpperCase())}
          />
        </label>
        <label>
          台账
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">选择用途</option>
            {migrationSheets.map((t) => (
              <option key={t.key} value={t.key}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          记录方向
          <select
            value={layout}
            onChange={(e) => setLayout(e.target.value as Action['layout'])}
          >
            <option value="row">每行一条</option>
            <option value="column">每列一条</option>
            <option value="repeat">重复登记卡</option>
            <option value="combined">房间与租约合表（租约台账）</option>
            <option value="unpivot">房号 × 年月（账单台账）</option>
            <option value="form">表单 · 向右或向下</option>
          </select>
        </label>
        {layout === 'form' && (
          <label>
            补充标签坐标（选填）
            <input
              value={label}
              placeholder="例如 B3 或 B3:C3"
              onChange={(e) => setLabel(e.target.value.toUpperCase().trim())}
            />
          </label>
        )}
        {layout !== 'repeat' && layout !== 'form' && (
          <>
            <label>
              表头第几{layout === 'column' ? '列' : '行'}
              <input
                type="number"
                min={1}
                value={header}
                onChange={(e) => setHeader(Number(e.target.value))}
              />
            </label>
            <label>
              数据起点
              <input
                type="number"
                min={header + 1}
                value={start}
                onChange={(e) => setStart(Number(e.target.value))}
              />
            </label>
          </>
        )}
      </div>
      <p className="supporting-text">
        保存会重新提取本区并清除本区旧确认。拆分时先缩小范围再新增，合并时先移除相邻区域再扩展。原格始终保留。
      </p>
      <div className={actions}>
        <Button
          size="small"
          color="primary"
          disabled={!range || !target}
          onClick={() =>
            save({
              action: 'region',
              nextRange: range,
              label: layout === 'form' && label ? label : undefined,
              layout,
              header,
              start,
              target,
            })
          }
        >
          {region ? '确认并重算区域' : '新增区域'}
        </Button>
        {region && (
          <>
            <Button
              size="small"
              onClick={() => save({ action: 'excludeRegion' })}
            >
              {region.excluded ? '恢复区域' : '排除区域'}
            </Button>
            <Button size="small" onClick={() => save({ action: 'delete' })}>
              移除边界
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

/** 更正原值与选格分开提交，批量映射不会复制值。 */
function FieldEditor({
  item,
  region,
  cells,
  save,
  locate,
}: {
  item: SmartFieldDto;
  region: SmartRegionDto;
  cells: Map<string, SourceCellDto>;
  save: Save;
  locate: (refs: string[]) => void;
}) {
  const choices = [
    ...(migrationSheets.find((t) => t.key === region.target)?.fields ?? []),
    ...(region.layout === 'combined'
      ? migrationSheets
          .find((t) => t.key === 'rooms')
          .fields.filter((c) => c.field !== 'roomNo')
      : []),
  ];
  const [field, setField] = useState(
    item.field ??
      item.recommendation ??
      item.selected ??
      (!item.semantic
        ? choices.find((c) => c.field === item.suggestion)?.field
        : undefined) ??
      '',
  );
  const [ref, setRef] = useState(
    item.source ?? (item.candidates.length === 1 ? item.candidates[0] : ''),
  );
  const [correction, setCorrection] = useState(item.correction ?? '');
  const count = region.records.filter(
    (r) =>
      !r.excluded &&
      r.fields.some(
        (f) => f.labels.at(-1) === item.labels.at(-1) && !f.excluded,
      ),
  ).length;
  return (
    <div className="grid gap-2 border-t border-line py-3">
      <div className={actions}>
        <strong>
          {item.label} · {labels[item.status ?? '']}
        </strong>
        <Button
          size="small"
          fill="none"
          className="brand-foreground"
          color="primary"
          onClick={() =>
            locate([...item.labels, ...(ref ? [ref] : item.candidates)])
          }
        >
          {item.labels.join('/')} →{' '}
          {ref || item.candidates.join('/') || '缺少来源'}
        </Button>
      </div>
      {item.semantic?.target === region.target &&
        item.semantic &&
        !item.field &&
        (item.selected === item.semantic.key ||
          item.suggestion === item.semantic.key) && (
          <p className="supporting-text">
            语义匹配{item.status === 'auto_accepted' ? '已采用' : '建议核对'} ·{' '}
            {choices.find((c) => c.field === item.semantic?.key)?.label}
          </p>
        )}
      {item.recommendation && !item.field && (
        <p className="supporting-text">
          {item.recommendedBy}建议 ·{' '}
          {choices.find((c) => c.field === item.recommendation)?.label ??
            item.recommendation}
          ，请核对原格后确认
        </p>
      )}
      {item.message && <p className="text-danger">{item.message}</p>}
      <div className="grid gap-2 sm:grid-cols-3">
        <label>
          业务字段
          <select value={field} onChange={(e) => setField(e.target.value)}>
            <option value="">请选择</option>
            <option value="apartmentCode">公寓编号</option>
            {region.target === 'leases' && (
              <option value="monthlyFee">
                自定义月费 · {item.label.split(' / ').at(-1)}
              </option>
            )}
            {choices.map((c) => (
              <option key={c.field} value={c.field}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          原始来源
          <select
            value={ref}
            onChange={(e) => {
              setRef(e.target.value);
              locate([...item.labels, e.target.value]);
            }}
          >
            <option value="">选择原格</option>
            {item.candidates.map((id) => (
              <option key={id} value={id}>
                {id} · {cells.get(id)?.display}
              </option>
            ))}
          </select>
        </label>
        <label>
          更正值（选填）
          <input
            placeholder={item.normalized ?? '保留原值'}
            value={correction}
            onChange={(e) => setCorrection(e.target.value)}
          />
        </label>
      </div>
      <div className={actions}>
        <Button
          size="small"
          disabled={!field || !ref}
          onClick={() => save({ action: 'field', field, ref, correction })}
        >
          确认字段
        </Button>
        {count > 1 && (
          <Button
            size="small"
            disabled={!field}
            onClick={() => save({ action: 'field', field, bulk: true })}
          >
            同表头映射 {count} 条
          </Button>
        )}
        {item.field || item.excluded ? (
          <Button size="small" onClick={() => save({ action: 'reset' })}>
            撤销确认
          </Button>
        ) : null}
        {!item.excluded && (
          <Button
            size="small"
            onClick={() => save({ action: 'field', field: 'exclude' })}
          >
            排除字段
          </Button>
        )}
      </div>
    </div>
  );
}

/** 补录独立于原始工作簿，撤销后仍能看到原来的缺项。 */
function Supplements({
  region,
  record,
  save,
}: {
  region: SmartRegionDto;
  record: SmartRecordDto;
  save: Save;
}) {
  const [field, setField] = useState('');
  const [value, setValue] = useState('');
  const choices = [
    { field: 'apartmentCode', label: '公寓编号' },
    ...(migrationSheets.find((t) => t.key === region.target)?.fields ?? []),
  ];
  const available = choices.filter(
    (c) => !record.fields.some((f) => !f.excluded && f.selected === c.field),
  );
  return (
    <details>
      <summary>
        补录缺少的字段 · {Object.keys(record.supplements ?? {}).length} 项
      </summary>
      {Object.entries(record.supplements ?? {}).map(([key, text]) => (
        <SwipeAction
          key={key}
          aria-label={`补录 ${choices.find((c) => c.field === key)?.label ?? key}`}
          rightActions={[
            {
              key: 'remove',
              color: 'danger',
              text: '撤销补录',
              onClick: () => save({ action: 'supplement', field: key }),
            },
          ]}
        >
          <div className="py-3 select-none">
            {choices.find((c) => c.field === key)?.label} · {text}
          </div>
        </SwipeAction>
      ))}
      <div className="grid gap-2 sm:grid-cols-3">
        <label>
          补录字段
          <select value={field} onChange={(e) => setField(e.target.value)}>
            <option value="">选择字段</option>
            {available.map((c) => (
              <option key={c.field} value={c.field}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          手工填写
          <input value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <Button
          size="small"
          disabled={!field || !value.trim()}
          onClick={() =>
            save({ action: 'supplement', field, correction: value })
          }
        >
          保存补录
        </Button>
      </div>
    </details>
  );
}

/** 分开统计物理区域、业务记录与原始单元格。 */
export function Overview({ smart }: { smart: SmartReviewDto }) {
  const regions = smart.sheets.flatMap((s) => s.regions);
  const records = regions
    .filter((r) => !r.excluded)
    .flatMap((r) => r.records)
    .filter((r) => !r.excluded);
  const fields = records.flatMap((r) => r.fields);
  const cells = smart.sheets.flatMap((s) => s.cells);
  const count = (status: string) =>
    fields.filter((f) => f.status === status).length;
  return (
    <p className="supporting-text">
      {smart.assistance && (
        <>
          {smart.assistance} · 请求 {smart.modelCalls ?? 0} 次<br />
        </>
      )}
      {smart.sheets.length} 张表 · {regions.length} 个区域 · {records.length}{' '}
      条记录
      <br />
      字段自动采用 {count('auto_accepted')} · 已确认 {count('user_confirmed')} ·
      待确认 {count('review_required')} · 阻断 {count('blocked')}
      <br />
      未解释 {cells.filter((c) => c.status === 'unresolved').length} 格 · 已排除{' '}
      {cells.filter((c) => c.status === 'excluded').length} 格 · 已操作{' '}
      {smart.operations} 次
    </p>
  );
}

/** 从工作表切换到具体记录，再按标签和值格回查原始内容。 */
export default function SmartReview({
  smart,
  batchId,
  updatedAt,
  digest,
  onSaved,
  disabled,
  errors,
}: {
  smart: SmartReviewDto;
  batchId: string;
  updatedAt: string;
  digest: string;
  onSaved: () => Promise<void>;
  disabled: boolean;
  errors: string[];
}) {
  const [index, setIndex] = useState(0);
  const [area, setArea] = useState(0);
  const [record, setRecord] = useState(0);
  const [focus, setFocus] = useState<string[]>([]);
  const [limit, setLimit] = useState(30);
  const sheet = smart.sheets[index] ?? smart.sheets[0];
  const region = sheet.regions[area];
  const rec = region?.records[record] ?? region?.records[0];
  const cells = new Map(sheet.cells.map((c) => [c.ref, c]));
  const excluded = new Set(sheet.excluded);
  const pending = sheet.cells.filter(
    (c) => c.status === 'unresolved' || excluded.has(c.ref),
  );
  const mutation = useMigrationImportsControllerReviewSmart({
    mutation: {
      onSuccess: onSaved,
      onError: (e) => Toast.show({ icon: 'fail', content: getErrorMessage(e) }),
    },
  });
  const save: Save = (action) =>
    mutation.mutate({
      batchId,
      data: {
        digest,
        updatedAt,
        sheet: sheet.name,
        range: region?.range,
        ...action,
      },
    });
  const locate = (refs: string[]) => {
    setFocus(refs);
    document
      .getElementById('smart-source')
      ?.scrollIntoView({ block: 'center' });
  };
  const selected = cells.get(focus.at(-1) ?? '');
  return (
    <fieldset
      className={styles.panel}
      disabled={disabled || mutation.isPending}
    >
      <section className="grid gap-3" id="smart-source">
        <Overview smart={smart} />
        <div className="grid gap-2 sm:grid-cols-2">
          <label>
            工作表
            <select
              value={index}
              onChange={(e) => {
                setIndex(Number(e.target.value));
                setArea(0);
                setRecord(0);
                setFocus([]);
              }}
            >
              {smart.sheets.map((s, i) => (
                <option key={s.name} value={i}>
                  {s.name} · {s.regions.length} 区
                </option>
              ))}
            </select>
          </label>
          <label>
            物理区域
            <select
              value={region ? area : -1}
              onChange={(e) => {
                setArea(Number(e.target.value));
                setRecord(0);
                setFocus([]);
              }}
            >
              {sheet.regions.map((r, i) => (
                <option key={r.range} value={i}>
                  {r.range} ·{' '}
                  {r.excluded
                    ? '已排除'
                    : r.issue
                      ? '待核对'
                      : r.records.length + ' 条'}
                </option>
              ))}
              <option value={-1}>＋ 新增区域</option>
            </select>
          </label>
        </div>
        {sheet.degraded && (
          <p role="alert">识别资源不可用，请手动划区并核对来源。</p>
        )}
        <SmartGrid
          key={sheet.name + focus.join(',')}
          sheet={sheet}
          range={region?.range}
          focus={focus}
          onSelect={(c) => setFocus([c.ref])}
        />
        {selected && (
          <p>
            {selected.ref} · {selected.display} · {labels[selected.status]}{' '}
            {selected.formula && '公式 ' + selected.formula}{' '}
            {selected.hidden && '（隐藏）'}
          </p>
        )}
      </section>
      <RegionEditor
        key={sheet.name + area + updatedAt}
        region={region}
        save={save}
      />
      {region && !region.excluded && rec && (
        <section className="grid gap-3">
          <label>
            核对记录
            <select
              value={region.records.indexOf(rec)}
              onChange={(e) => setRecord(Number(e.target.value))}
            >
              {region.records.map((r, i) => (
                <option key={r.id} value={i}>
                  {i + 1} ·{' '}
                  {r.fields
                    .slice(0, 2)
                    .map((f) => cells.get(f.source || f.ref)?.display)
                    .join(' / ')}{' '}
                  ·{' '}
                  {r.excluded
                    ? '已排除'
                    : r.fields.filter((f) => f.code).length + ' 项待核对'}
                </option>
              ))}
            </select>
          </label>
          <Button
            size="small"
            onClick={() => save({ action: 'excludeRecord', record: rec.id })}
          >
            {rec.excluded ? '恢复记录' : '排除本条记录'}
          </Button>
          {rec.periodHint && (
            <p>
              原表月份提示 · {rec.periodHint.slice(0, 7)}
              ，请补录账期并核对是否未结清。
            </p>
          )}
          {rec.issue && <p>{rec.issue}</p>}
          {!rec.excluded && region.target && (
            <Supplements
              key={updatedAt + rec.id}
              region={region}
              record={rec}
              save={(a) => save({ ...a, record: rec.id })}
            />
          )}
          {!rec.excluded &&
            rec.fields.map((f) => (
              <FieldEditor
                key={updatedAt + rec.id + f.labels.join()}
                item={f}
                region={region}
                cells={cells}
                locate={locate}
                save={(a) =>
                  save({ ...a, record: rec.id, label: f.labels.at(-1) })
                }
              />
            ))}
        </section>
      )}
      {pending.length > 0 && (
        <section>
          <h2>未解释与单格排除</h2>
          {pending.slice(0, limit).map((c) => (
            <SwipeAction
              key={c.ref}
              aria-label={`单元格 ${c.ref} 的操作`}
              rightActions={[
                {
                  key: 'locate',
                  color: 'primary',
                  text: '定位原表',
                  onClick: () => locate([c.ref]),
                },
                {
                  key: 'toggle',
                  text: c.status === 'excluded' ? '恢复' : '排除',
                  onClick: () => save({ action: 'excludeCell', ref: c.ref }),
                },
              ]}
            >
              <div className="py-3 select-none">
                {c.ref} · {c.display.slice(0, 36) || '公式'}
              </div>
            </SwipeAction>
          ))}
          {pending.length > limit && (
            <Button size="small" onClick={() => setLimit(limit + 30)}>
              更多来源
            </Button>
          )}
        </section>
      )}
      <section className="grid gap-2">
        <h2>业务关联</h2>
        {errors.length > 0 && (
          <details>
            <summary>待解决 {errors.length} 项</summary>
            {errors.slice(0, limit).map((e, i) => (
              <p key={i}>{e}</p>
            ))}
            {errors.length > limit && (
              <Button size="small" onClick={() => setLimit(limit + 30)}>
                更多问题
              </Button>
            )}
          </details>
        )}
        <div className="max-h-64 overflow-auto">
          {smart.links.map((link, i) => (
            <p key={i}>{link}</p>
          ))}
        </div>
        <Button
          size="small"
          color="primary"
          disabled={!!errors.length && !smart.confirmedLinks}
          onClick={() => save({ action: 'links' })}
        >
          {smart.confirmedLinks ? '撤销关联确认' : '确认以上关联'}
        </Button>
        <Button
          size="small"
          onClick={async () => {
            if (
              await Dialog.confirm({
                content: '重新识别会清除本批次的手工选择和更正，继续吗？',
              })
            )
              save({ action: 'recognize' });
          }}
        >
          重新识别原件
        </Button>
      </section>
    </fieldset>
  );
}
