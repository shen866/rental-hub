import { businessContext } from '../../../shared/database/business-context';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { type EntityManager } from 'typeorm';
import type {
  SmartRegionDto,
  SmartSheetDto,
  SmartReviewDto,
  SmartFieldDto,
} from '../dto/smart-review.dto';
import { ImportTemplate } from '../entities/import-model.entity';
import {
  targets,
  normalizeHeader,
  suggestFields,
  fieldLabels,
} from '../parsers/sheet-field-matching';
import { decideReview } from './decision';
import { bounds, intersects, rebuild } from './regions';
import { planTarget, roomExtras } from './plan';
import { ask, type Provider } from './provider';

const proposal = z.strictObject({
  target: z.enum(['rooms', 'leases', 'apartments', 'openingBills']),
  layout: z.enum(['row', 'column', 'form', 'repeat', 'combined', 'unpivot']),
  mapping: z
    .array(z.strictObject({ ref: z.string().max(32), key: z.string().max(40) }))
    .max(100),
});
const last = (f: SmartFieldDto) => f.labels.at(-1)!;
const allFields = (region: SmartRegionDto) =>
  region.records.flatMap((rec) => rec.fields);
const unique = (region: SmartRegionDto) =>
  new Map(allFields(region).map((f) => [last(f), f]));
const list = (region: SmartRegionDto) =>
  ['row', 'column'].includes(region.layout);

/** 用正式字段补充列表候选，不跨越分区否决或把收款登记解释为租约。 */
export function recoverLists(sheet: SmartSheetDto) {
  if (sheet.degraded) return;
  for (const region of [...sheet.regions]) {
    if (
      list(region) ||
      region.reasons.some((s) =>
        /partition_veto|search_exhausted|repeated_header/.test(s),
      )
    )
      continue;
    const box = bounds(region.range);
    const cells = sheet.cells.filter((c) => intersects(c, box));
    const options: { target: string; layout: string; header: number }[] = [];
    for (const axis of ['row', 'col'] as const) {
      const edge = box[axis];
      const headers = cells
        .filter((c) => c[axis] === edge)
        .sort((a, b) => a.row - b.row || a.col - b.col);
      if (
        headers.length < 2 ||
        headers.some(
          (c) => c.type !== 's' || c.hidden || c.formula || c.ref.includes(':'),
        )
      )
        continue;
      if (headers.some((c) => /应收金额|实收|收款|到账|收缴/.test(c.display)))
        continue;
      const names = headers.map((c) => c.display);
      const next = cells.filter((c) => c[axis] === edge + 1);
      if (
        next.length < 2 ||
        next.some((c) => fieldLabels.has(normalizeHeader(c.display)))
      )
        continue;
      for (const t of targets) {
        const keys = suggestFields('', names, t).filter(Boolean);
        if (
          keys.length < 2 ||
          keys.length < names.length * 0.6 ||
          !keys.some(
            (k) =>
              targets.filter((x) => x.columns.some((c) => c.field === k))
                .length === 1,
          )
        )
          continue;
        options.push({
          target: t.key,
          layout: axis === 'row' ? 'row' : 'column',
          header: edge,
        });
      }
    }
    if (options.length !== 1) continue;
    const candidate = options[0];
    try {
      rebuild(sheet, region, {
        ...candidate,
        action: 'region',
        nextRange: region.range,
        updatedAt: '',
        digest: '',
      });
    } catch {
      continue;
    }
    const result = sheet.regions.find((r) => r.range === region.range)!;
    result.plan = '正式台账表头';
    result.confirmed = false;
    result.needsApproval = true;
  }
}

/** 只发送受控词汇和坐标。姓名、号码、地址明细、原值、工作表名称均不进入请求。 */
function vocabulary(label: string) {
  const clean = normalizeHeader(label);
  if (fieldLabels.has(clean)) return clean;
  return clean
    .match(
      /承租人|出租人|房东|业主|住户|房客|租户|租客|公寓|房间|项目|整租|拿房|合同|租约|房号|几号房|名字|姓名|电话|联系|手机|地址|月份|时间|日期|开始|结束|到期|入住|起租|搬入|搬出|每月|每期|每年|房钱|多少钱|租金|房租|月租|押金|押了多少|保证金|余额|已退|未退|收款|账单|应收|应付|实付|实收|到账|合计|水表|电表|读数|底数|上期|本期|单价|金额|交|付|收|未|不|退/g,
    )
    ?.join(' ')
    .slice(0, 80);
}

const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const minimumHeaderOverlap = 0.8;

/** 同一请求内共享单元格索引。指纹包含契约、方向、父表头和类型，不持久化表头原文或明细。 */
function templateShape(
  smart: SmartReviewDto,
  types: Map<string, string | undefined>,
  r: SmartRegionDto,
) {
  const headers: Record<string, string> = {};
  for (const [ref, f] of unique(r)) {
    headers[ref] = digest([
      smart.version,
      r.target,
      r.layout,
      f.label,
      f.labels.length,
      types.get(f.ref),
    ]);
  }
  const signature = digest([
    r.header,
    r.start ?? r.header + 1,
    Object.entries(headers).sort(),
  ]);
  return { signature, headers };
}

/** 近似模板仅迁移唯一同名同类型的建议，Jaccard 并列或表头重名时弃权。 */
export function nearby(
  headers: Record<string, string>,
  saved: ImportTemplate[],
) {
  const current = Object.values(headers);
  const keys = new Set(current);
  if (!keys.size || keys.size !== current.length) return;
  const scored = saved
    .flatMap((t) => {
      const prior = Object.values(t.headers);
      if (new Set(prior).size !== prior.length) return [];
      const matches = prior.filter((k) => keys.has(k)).length;
      const score = matches / (keys.size + prior.length - matches);
      return score >= minimumHeaderOverlap ? [{ score, t }] : [];
    })
    .sort((a, b) => b.score - a.score);
  if (!scored.length || scored[1]?.score === scored[0].score) return;
  const t = scored[0].t;
  const refs = new Map(Object.entries(headers).map(([ref, h]) => [h, ref]));
  return t.mapping.flatMap(({ ref, key }) => {
    const currentRef = refs.get(t.headers[ref]);
    return currentRef ? [{ ref: currentRef, key }] : [];
  });
}

/** 只记住已成功迁入、整列一致且由经办人明确选择的字段，绝不缓存值和个人更正。 */
export async function remember(
  manager: EntityManager,
  operator: string,
  smart: SmartReviewDto,
) {
  const templates = new Map<string, ImportTemplate>();
  for (const sheet of smart.sheets) {
    const types = new Map(sheet.cells.map((c) => [c.ref, c.type]));
    for (const region of sheet.regions) {
      if (!list(region) || region.excluded || !region.target) continue;
      const fields = region.records
        .filter((r) => !r.excluded)
        .flatMap((r) => r.fields.filter((f) => !f.excluded));
      const mapping = [...unique(region)].flatMap(([ref, f]) =>
        f.field &&
        fields.some((x) => last(x) === ref) &&
        fields.every((x) => last(x) !== ref || x.field === f.field)
          ? [{ ref, key: f.field }]
          : [],
      );
      if (!mapping.length) continue;
      const shape = templateShape(smart, types, region);
      templates.set(shape.signature, { operator, ...shape, mapping });
    }
  }
  if (templates.size && businessContext.getStore()) {
    for (const t of templates.values())
      await manager.query(
        `INSERT INTO import_plan_templates(operator,signature,headers,mapping) VALUES ($1,$2,$3,$4)
    ON CONFLICT ("scopeId",operator,signature) DO UPDATE SET headers=excluded.headers,mapping=excluded.mapping`,
        [
          t.operator,
          t.signature,
          JSON.stringify(t.headers),
          JSON.stringify(t.mapping),
        ],
      );
    return;
  }
  if (templates.size)
    await manager
      .getRepository(ImportTemplate)
      .upsert([...templates.values()], ['operator', 'signature']);
}

/** 模型只可引用本区已识别的公开表头和正式列。整份计划通过后才添加建议。 */
export function recommend(
  region: SmartRegionDto,
  raw: unknown,
  source: string,
) {
  const plan = proposal.parse(raw);
  const target = planTarget({
    ...region,
    target: plan.target,
    layout: plan.layout,
  });
  if (
    !target ||
    region.layout !== plan.layout ||
    (region.target && region.target !== plan.target)
  )
    throw Error('target');
  const known = unique(region);
  const mappings = new Map(plan.mapping.map((m) => [m.ref, m.key]));
  if (
    mappings.size !== plan.mapping.length ||
    new Set(mappings.values()).size !== mappings.size
  )
    throw Error('duplicate');
  for (const [ref, key] of mappings) {
    const f = known.get(ref);
    if (
      !f ||
      !target.columns.some((c) => c.field === key) ||
      (source === '大模型' &&
        !vocabulary(f.label) &&
        f.recommendedBy !== '交叉表')
    )
      throw Error('invalid mapping');
  }
  if (!mappings.size) return;
  if (!region.target) {
    region.target = plan.target;
    region.needsApproval = true;
    region.plan = source;
  }
  for (const f of allFields(region)) {
    const key = mappings.get(last(f));
    if (
      !key ||
      f.status === 'auto_accepted' ||
      f.field ||
      f.excluded ||
      f.recommendation
    )
      continue;
    f.recommendation = key;
    f.recommendedBy = source;
  }
}

/**
 * 只为尚未确定用途的区域生成合法备选。执行器在独立副本上试读，
 * 无法按原格完整建立关系的方案不发给模型，返回结果仍需人工确认。
 */
function alternatives(sheet: SmartSheetDto, r: SmartRegionDto) {
  const plans: SmartRegionDto[] = [];
  if (r.records.length) plans.push(r);
  if (
    r.target ||
    r.confirmed ||
    r.reasons.some((x) => /partition_veto|search_exhausted/.test(x))
  )
    return plans;
  const box = bounds(r.range);
  const cells = sheet.cells.filter((c) => intersects(c, box));
  const names = cells.filter((c) => c.row === box.row).map((c) => c.display);
  const layouts = ['row', 'column'];
  if (names.some((name) => /^\d{4}[年./-]/.test(name))) layouts.push('unpivot');
  if (
    names.some((n) =>
      suggestFields(
        '',
        [n],
        targets.find((t) => t.key === 'rooms')!,
      ).some((k) => roomExtras.some((c) => c.field === k)),
    ) &&
    names.some((n) => /租客|租户|承租人/.test(n))
  )
    layouts.push('combined');
  if (
    cells.filter(
      (c) => c.col === box.col && fieldLabels.has(normalizeHeader(c.display)),
    ).length >= 2
  )
    layouts.push('repeat');
  for (const layout of layouts) {
    if (layout === r.layout && r.records.length) continue;
    const headers = cells.filter((c) =>
      layout === 'column' ? c.col === box.col : c.row === box.row,
    );
    if (
      layout !== 'repeat' &&
      layout !== 'unpivot' &&
      headers.filter((c) => !c.hidden && !c.formula && vocabulary(c.display))
        .length < 2
    )
      continue;
    const preview: SmartSheetDto = { ...sheet, regions: [], excluded: [] };
    try {
      rebuild(preview, undefined, {
        action: 'region',
        layout,
        target: layout === 'unpivot' ? 'openingBills' : 'leases',
        header: layout === 'column' ? box.col : box.row,
        nextRange: r.range,
        digest: '',
        updatedAt: '',
      });
      const candidate = preview.regions[0];
      if (!['unpivot', 'combined'].includes(layout)) delete candidate.target;
      candidate.confirmed = false;
      candidate.needsApproval = true;
      candidate.plan = '大模型布局候选';
      plans.push(candidate);
    } catch {
      continue;
    }
  }
  return plans;
}

/** 生成白名单上下文，不把任何用户单元格原文作为指令或模型数据。 */
function context(sheet: SmartSheetDto, r: SmartRegionDto) {
  const cells = new Map(sheet.cells.map((c) => [c.ref, c]));
  const headers = [...unique(r)].flatMap(([ref, f]) => {
    const label =
      r.layout === 'unpivot' && f.recommendedBy === '交叉表'
        ? '年月金额'
        : vocabulary(f.label);
    if (
      !label ||
      f.labels.some(
        (l) => !cells.has(l) || cells.get(l)?.formula || cells.get(l)?.hidden,
      )
    )
      return [];
    return [
      {
        ref,
        label,
        type: cells.get(f.ref)?.type,
        local: f.selected ?? f.semantic?.key,
        needs:
          !f.recommendation &&
          f.status !== 'auto_accepted' &&
          !f.field &&
          (!f.selected || f.code === 'conflict' || f.code === 'mapping'),
      },
    ];
  });
  if (!headers.some((h) => h.needs) || headers.length > 100) return;
  const catalog = targets
    .filter((t) => !r.target || t.key === r.target)
    .map((t) => ({
      target: t.key,
      columns: Object.fromEntries(
        (r.layout === 'combined'
          ? [...t.columns, ...roomExtras]
          : t.columns
        ).map((c) => [c.field, c.header]),
      ),
    }));
  return { headers, catalog, layout: r.layout };
}

/** 按文件限制调用次数和总等待时间，模板命中或本地证据充分时无远程请求。 */
export async function assist(
  manager: EntityManager,
  operator: string,
  smart: SmartReviewDto,
  provider?: Provider,
) {
  decideReview(smart);
  const jobs = smart.sheets.flatMap((sheet) => {
    if (sheet.degraded) return [];
    const types = new Map(sheet.cells.map((c) => [c.ref, c.type]));
    return sheet.regions
      .filter((r) => !r.excluded)
      .map((r) => ({ sheet, r, ...templateShape(smart, types, r) }));
  });
  if (!jobs.length) return;
  const saved = await manager
    .getRepository(ImportTemplate)
    .find({ where: { operator }, take: 256, order: { signature: 'ASC' } });
  const templates = new Map(saved.map((t) => [t.signature, t.mapping]));
  let matched = false;
  let failed = false;
  smart.modelCalls = 0;
  if (provider)
    smart.modelVersion = provider.format + '/' + provider.model + '/plan-v1';
  const deadline = Date.now() + (provider?.timeoutSeconds ?? 0) * 1000;
  for (const { sheet, r, signature: id, headers } of jobs) {
    const exact = templates.get(id);
    const mapping =
      exact ?? (list(r) && r.target ? nearby(headers, saved) : undefined);
    if (mapping?.length && r.target) {
      try {
        recommend(
          r,
          { target: r.target, layout: r.layout, mapping },
          exact ? '历史模板' : '相似模板',
        );
        matched = true;
      } catch {
        templates.delete(id);
      }
    }
    if (
      !provider ||
      smart.modelCalls >= provider.maxCalls ||
      deadline - Date.now() < 1000
    )
      continue;
    if (mapping && templates.has(id)) continue;
    const candidates = alternatives(sheet, r);
    const data = candidates.flatMap(
      (candidate) => context(sheet, candidate) ?? [],
    );
    if (!data.length) continue;
    const instruction =
      '选择一个候选布局和匹配台账。row 按行，column 按列，repeat 重复卡片，combined 房间和租约合表，unpivot 年月交叉表。只建议需要核对的列。仅返回 JSON {"target":"台账键","layout":"给定方向","mapping":[{"ref":"表头坐标","key":"字段键"}]}。不重复字段，不确定时省略，禁止推算原值。区分房东与租客、合同与收款、余额与押金。';
    const prompt = instruction + JSON.stringify(data);
    if (
      Buffer.byteLength(prompt) + provider.maxOutputTokens + 256 >
      provider.contextWindow
    ) {
      failed = true;
      continue;
    }
    smart.modelCalls++;
    try {
      const plan = proposal.parse(
        await ask(
          {
            ...provider,
            timeoutSeconds: Math.max(
              1,
              Math.floor((deadline - Date.now()) / 1000),
            ),
          },
          prompt,
        ),
      );
      const chosen = data.find((d) => d.layout === plan.layout);
      const candidate = candidates.find((c) => c.layout === plan.layout);
      if (
        !chosen ||
        !candidate ||
        plan.mapping.some((m) => !chosen.headers.some((h) => h.ref === m.ref))
      )
        throw Error('ref');
      if (!plan.mapping.length) continue;
      recommend(candidate, plan, '大模型');
      if (candidate !== r) sheet.regions[sheet.regions.indexOf(r)] = candidate;
    } catch {
      failed = true;
    }
  }
  if (failed) smart.assistance = '部分模型建议不可用或未通过校验，请按原表核对';
  else if (smart.modelCalls)
    smart.assistance = '模型建议仅供核对，确认后才会采用';
  else if (matched) smart.assistance = '已匹配本人的历史模板，请核对字段';
}
