/** @file 阶段⑧。生成带复核状态的报告和离线 HTML，允许用户导出字段映射与来源格选择。 */

import { createHash } from 'node:crypto';
import type { ReviewBatch } from './domain.ts';
import type { Report, FieldKey, SourceField, SourceRecord } from './types.ts';
import { fields } from './fields.ts';

/** 阶段⑧只标注复核状态，最终报告由批次统一校验和生成。 */
export function buildPreview(batch: ReviewBatch) {
  for (const item of batch) {
    for (const f of item.record.fields) {
      const warning = item.draft.issues.some(
        (issue) =>
          issue.ref &&
          issue.ref === f.valueRef &&
          issue.code !== 'unmapped_field',
      );
      f.risk = f.exclusion
        ? 'excluded'
        : warning
          ? 'invalid'
          : item.uses(f)
            ? 'auto'
            : f.suggestion
              ? 'suggest'
              : f.status === 'blank'
                ? 'invalid'
                : 'confirm';
    }
  }
}

const esc = (x: unknown) =>
  String(
    x == null ? '' : typeof x === 'string' ? x : JSON.stringify(x),
  ).replace(
    /[&<>"']/gu,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );

/** 导出内容只来自用户确认，不依赖预览页的展示状态。 */
function savedFeedback(report: Report) {
  const saved = {
    version: 1,
    mappings: {} as Record<string, string>,
    pairs: {} as Record<string, string>,
  };

  for (const record of report.records)
    for (const field of record.fields) {
      if (field.confirmedMapping && field.mappingId)
        saved.mappings[field.mappingId] = field.confirmedMapping;
      if (field.selection === 'user' && field.pairId && field.valueRef)
        saved.pairs[field.pairId] = field.valueRef;
    }

  return saved;
}

const statuses = {
  auto: '已采用',
  suggest: '建议匹配',
  confirm: '待确认',
  invalid: '异常或空白',
  excluded: '已排除',
};

const choices = Object.entries(fields)
  .map(
    ([k, f]) => '<option value="' + k + '">' + esc(f.aliases[0]) + '</option>',
  )
  .join('');

/** 每份报告建立一次来源索引，按记录渲染业务草稿和对应的复核控件。 */
class ReviewRenderer {
  /** 按记录标识索引来源字段，避免依赖来源数组与草稿数组的排列位置。 */
  private readonly records: Map<string, SourceRecord>;

  /** 为本份报告创建独立的来源索引。 */
  constructor(records: SourceRecord[]) {
    this.records = new Map(records.map((record) => [record.id, record]));
  }

  /** 根据配对状态、排除原因和风险标记返回可用控件，无需操作时返回空字符串。 */
  private action(f: SourceField) {
    const options = (f.candidates ?? []).filter((c) => !c.missing);

    // 展示非空候选以便核对原表，下拉框只允许选择通过校验的格子。
    const hint = options
      .map((c) => esc(c.id) + '（' + esc(c.display) + '）')
      .join('、');
    let action = '';
    if ((f.status === 'review' || f.selection === 'user') && !f.exclusion) {
      action = hint || '右方和下方没有可用值';
      if (options.some((c) => c.eligible))
        action +=
          '<select data-kind="pairs" data-id="' +
          esc(f.pairId) +
          '"><option value="">暂不选择</option>' +
          options
            .filter((c) => c.eligible)
            .map(
              (c) =>
                '<option value="' +
                esc(c.id) +
                '">' +
                esc(c.id) +
                ' · ' +
                esc(c.display) +
                '</option>',
            )
            .join('') +
          '</select>';
    } else if (
      f.status === 'selected' &&
      (!f.exclusion || f.confirmedMapping) &&
      f.risk !== 'invalid'
    ) {
      action =
        '<select data-kind="mappings" data-id="' +
        esc(f.mappingId) +
        '"><option value="">保持当前判断</option>' +
        choices +
        '<option value="exclude">确认排除</option></select>';
    }

    return action;
  }

  /** 按来源记录标识生成逐字段的原值、状态及选择控件。 */
  private controls(id: string) {
    return (this.records.get(id)?.fields ?? [])
      .map((f) => {
        return (
          '<tr><td>' +
          esc(f.label) +
          ' · ' +
          esc(f.labelRefs.join('/')) +
          '</td><td>' +
          esc(f.valueRef ?? '') +
          ' ' +
          esc(f.display ?? '') +
          '</td><td class="' +
          f.risk +
          '">' +
          statuses[f.risk ?? 'confirm'] +
          ' ' +
          esc(
            f.exclusion ??
              (f.suggestion
                ? fields[f.suggestion].aliases[0]
                : (f.reason ?? '')),
          ) +
          '</td><td>' +
          this.action(f) +
          '</td></tr>'
        );
      })
      .join('');
  }

  /** 按草稿顺序生成业务值、来源、确认控件和问题详情的 HTML 片段。 */
  sections(drafts: Report['drafts']) {
    return drafts
      .map(
        (d) =>
          '<section><h2>' +
          esc(d.sourceRecordId) +
          '</h2><p>' +
          esc(d.recordKind) +
          '</p><table><thead><tr><th>目标字段</th><th>提取值</th><th>来源 Sheet!格子</th><th>字段匹配</th></tr></thead><tbody>' +
          Object.entries(d.fields)
            .map(
              ([k, v]) =>
                '<tr><td>' +
                esc(fields[k as FieldKey]?.aliases[0] + ' / ' + k) +
                '</td><td>' +
                esc(v) +
                '</td><td>' +
                esc(
                  d.sources[k as FieldKey]!.sheet +
                    '!' +
                    d.sources[k as FieldKey]!.valueRef,
                ) +
                '</td><td>' +
                esc(d.sources[k as FieldKey]!.mapping) +
                '</td></tr>',
            )
            .join('') +
          '</tbody></table><h3>来源与确认</h3><table><tr><th>标签</th><th>原值</th><th>状态</th><th>确认选择</th></tr>' +
          this.controls(d.sourceRecordId) +
          '</table><details><summary>校验与关联问题 (' +
          d.issues.length +
          ')</summary>' +
          '<pre>' +
          esc(JSON.stringify(d.issues, null, 2)) +
          '</pre></details></section>',
      )
      .join('');
  }
}

/** 渲染本地复核页，只导出确认选择，由下次提取重新校验。 */
export function html(report: Report) {
  const saved = savedFeedback(report);
  const sections = new ReviewRenderer(report.records).sections(report.drafts);

  // 相同映射 ID 的控件同步更新，整列表头只需确认一次。选格使用独立的表单指纹。
  const script = `
const feedback=${JSON.stringify(saved).replaceAll('<', '\\u003c')}
const selects=document.querySelectorAll('select[data-id]')
for(const select of selects){
  select.value=feedback[select.dataset.kind][select.dataset.id]||''
  select.onchange=()=>{
  const {kind,id}=select.dataset
  if(select.value)feedback[kind][id]=select.value
  else delete feedback[kind][id]
  for(const item of selects)if(item.dataset.id===id)item.value=select.value
  updateCount()
  }
}
function updateCount(){ document.getElementById('count').textContent='已选择 '+(Object.keys(feedback.pairs).length+Object.keys(feedback.mappings).length)+' 项'
}
updateCount()
document.getElementById('save').onclick=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(feedback,null,2)],{type:'application/json'}))
  a.download='feedback.json'; a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
`;

  // 对最终嵌入的脚本文本计算摘要，预览页只允许执行这段脚本。
  const digest = createHash('sha256').update(script).digest('base64');
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`;
  return (
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8">' +
    policy +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>RentalHub Excel 提取预览</title>' +
    '<style>body{font:16px/1.55 system-ui;margin:32px auto;padding:0 16px;max-width:1100px;color:#172039;background:#f5f7fb}section{background:white;border:1px solid #dbe2ef;border-radius:12px;padding:16px;margin-block:16px;overflow:auto}table{width:100%;border-collapse:collapse}td,th{padding:8px;text-align:left;border-bottom:1px solid #e1e6ef}summary{cursor:pointer;margin-top:10px}pre{white-space:pre-wrap}h1{margin-bottom:0}select,button{padding:7px;border:1px solid #9daec5;border-radius:6px;background:white}button{background:#184f89;color:white;cursor:pointer}.auto{color:#176647}.confirm,.suggest{color:#955806}.invalid{color:#a12936}.excluded{color:#687589}td{overflow-wrap:anywhere}</style>' +
    '<main><h1>RentalHub Excel 提取预览</h1><p>只读实验 · ' +
    esc(report.mode) +
    ' · 不写入 RentalHub</p>' +
    '<p>同一表头的映射会同步到整列或整行。选格仅适用于当前表单。导出后用 --feedback 重新生成预览并校验。</p><button id="save">导出本次确认</button> <span id="count">尚未选择</span>' +
    '<details><summary>识别区域和区域级待复核（' +
    report.issues.length +
    '）</summary><pre>' +
    esc(
      JSON.stringify(
        { regions: report.regions, issues: report.issues },
        null,
        2,
      ),
    ) +
    '</pre></details>' +
    sections +
    '</main><script>' +
    script +
    '</script></html>'
  );
}
