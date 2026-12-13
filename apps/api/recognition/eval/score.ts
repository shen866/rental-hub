/** @file 逐项对照真值、定位失败阶段，并分别统计自动填写和用户复核。 */

import type { Report, FieldKey, Value } from '../core/types.ts';
import type { AcceptanceTruth, Template, Probe } from '../data/workbooks.ts';
import type { Card } from '../data/cases.ts';

const ratio = (hits: number, total: number) => ({
  hits,
  total,
  rate: total ? hits / total : null,
});
const regionId = (f: Template) => f.sheet + '!' + f.range;

/** 按记录和标签格对齐真值，业务键错误时仍能追溯来源。 */
export function score(report: Report, templates: Template[]) {
  const sheets = new Set(templates.map((f) => f.sheet));
  const actualRegions = report.regions.filter((r) => sheets.has(r.sheet));
  const regions = [],
    cases = [],
    covered = new Set(),
    annotated = new Set();

  for (const f of templates) {
    const region = report.regions.find((r) => r.id === regionId(f));
    const regionOK =
      !!region &&
      region.kind === f.kind &&
      region.axis === f.axis &&
      region.headerLine === f.headerLine;
    regions.push({
      sheet: f.sheet,
      expected: {
        range: f.range,
        kind: f.kind,
        axis: f.axis,
        headerLine: f.headerLine,
      },
      actual: region ?? null,
      correct: regionOK,
    });

    for (const [record, label, key, value, ref, decision] of f.truth) {
      const id = regionId(f) + ':' + record;
      annotated.add(JSON.stringify([id, label]));
      const source = report.records
        .find((r) => r.id === id)
        ?.fields.find((x) => x.labelRefs.includes(label));

      const draft = report.drafts.find((d) => d.sourceRecordId === id);
      const outputs = Object.entries(draft?.sources ?? {}).filter(([, s]) =>
        s.labelRefs.includes(label),
      );

      // 有目标键和值即可检查候选召回，其中也包括应交给用户的争议项。
      const positive = key !== null && value !== null;
      const candidates =
        source?.candidates?.map((c) => c.id) ??
        (source?.valueRef ? [source.valueRef] : []);
      const recalled = candidates.includes(ref);
      const picked = source?.status === 'selected' && source.valueRef === ref;
      const actual = outputs.map(([k, s]) => {
        covered.add(JSON.stringify([id, k]));
        return {
          key: k,
          value: draft!.fields[k as FieldKey],
          sheet: s.sheet,
          ref: s.valueRef,
        };
      });

      // 金额可能相同，必须同时核对业务键、值、工作表和来源坐标。
      const exact =
        positive &&
        actual.length === 1 &&
        actual[0].key === key &&
        Object.is(actual[0].value, value) &&
        actual[0].ref === ref &&
        actual[0].sheet === f.sheet;

      const review =
        !!source &&
        !source.exclusion &&
        !actual.length &&
        (source.status !== 'selected' ||
          draft?.issues.some(
            (i) =>
              i.ref === source.valueRef ||
              (i.field === key && i.code === 'duplicate_field'),
          ));

      const status = actual.length
        ? exact
          ? 'correct'
          : 'wrong'
        : review
          ? 'review'
          : positive
            ? 'missing'
            : source?.exclusion
              ? 'excluded'
              : 'empty';

      const stage = !regionOK
        ? '分区'
        : !positive && !actual.length
          ? null
          : !recalled
            ? '候选'
            : !picked ||
                actual.some(
                  (x) =>
                    x.key === key && (x.ref !== ref || x.sheet !== f.sheet),
                )
              ? '配对'
              : !exact
                ? '字段映射'
                : null;

      // 人工指定的决策优先，其余按业务键和值推导排除、空白或自动填写。
      const expectation =
        decision ??
        (key === null ? 'exclude' : value === null ? 'blank' : 'auto');

      // 争议项必须召回正确候选，并在对应记录和标签上明确提示歧义。
      const confirmation =
        expectation === 'confirm' &&
        regionOK &&
        status === 'review' &&
        recalled &&
        source?.reason === 'ambiguous_candidates' &&
        draft?.issues.some((i) => i.field === key && i.refs?.includes(label));
      cases.push({
        expectation,
        exclusion: source?.exclusion,
        confirmation,
        id: id + '@' + label,
        family: f.family,
        expected: { key, value, ref },
        positive,
        regionOK,
        candidates,
        recalled,
        picked,
        selectedRef: source?.valueRef ?? null,
        actual,
        status,
        stage,
        reason: source?.reason ?? null,
        issues:
          draft?.issues.filter(
            (i) =>
              i.ref === source?.valueRef ||
              i.refs?.includes(label) ||
              (i.code === 'duplicate_field' && i.field === key),
          ) ?? [],
      });
    }
  }

  // 反向检查真值未覆盖的输出，防止额外填入的字段逃过计分。
  for (const d of report.drafts)
    for (const [key, s] of Object.entries(d.sources)) {
      if (
        sheets.has(s.sheet) &&
        !covered.has(JSON.stringify([d.sourceRecordId, key]))
      ) {
        cases.push({
          id: d.sourceRecordId + '@unexpected:' + key,
          positive: false,
          status: 'wrong',
          stage: regions.some(
            (r) =>
              r.correct &&
              r.actual!.id ===
                report.records.find((x) => x.id === d.sourceRecordId)?.regionId,
          )
            ? '字段映射'
            : '分区',
          actual: [
            {
              key,
              value: d.fields[key as FieldKey],
              sheet: s.sheet,
              ref: s.valueRef,
            },
          ],
        });
      }
    }

  // 另计标注之外的复核请求，避免将多余提示算成成功召回。
  for (const record of report.records.filter((r) => sheets.has(r.sheet))) {
    const draft = report.drafts.find((d) => d.sourceRecordId === record.id);
    for (const source of record.fields) {
      if (
        source.labelRefs.some((label) =>
          annotated.has(JSON.stringify([record.id, label])),
        )
      )
        continue;
      const issues = draft!.issues.filter(
        (i) =>
          (i.ref && i.ref === source.valueRef) ||
          i.refs?.some((ref) => source.labelRefs.includes(ref)),
      );
      if (!issues.length && source.status !== 'review') continue;
      cases.push({
        id: record.id + '@extra-review:' + source.labelRefs.join('/'),
        positive: false,
        status: 'review',
        stage: regions.some(
          (r) => r.correct && r.actual!.id === record.regionId,
        )
          ? '字段映射'
          : '分区',
        issues,
      });
    }
  }

  // 按指标分别选择分母，候选召回与自动填写的考察范围不同。
  const positives = cases.filter((x) => x.positive),
    recalled = positives.filter((x) => x.recalled);
  const picked = positives.filter((x) => x.picked);
  const count = (
    items: {
      /** 逐项评分得到的实际状态，如 correct、wrong 或 review。 */
      status: string;
    }[],
    status: string,
  ) => items.filter((x) => x.status === status).length;
  const regionHits = regions.filter((r) => r.correct).length;
  const automatic = cases.filter((x) => x.expectation === 'auto'),
    confirmations = cases.filter((x) => x.expectation === 'confirm');
  const held = cases.filter(
    (x) => x.expectation === 'blank' || x.expectation === 'exclude',
  );
  return {
    regions,
    actualRegions,
    cases,
    summary: {
      autoCorrect: ratio(
        automatic.filter((x) => x.status === 'correct').length,
        automatic.length,
      ),
      confirmationRecall: ratio(
        confirmations.filter((x) => x.confirmation).length,
        confirmations.length,
      ),
      blankOrExcluded: ratio(
        held.filter((x) => x.regionOK && x.recalled && !x.actual.length).length,
        held.length,
      ),
      regionRecall: ratio(regionHits, regions.length),
      regionPrecision: ratio(regionHits, actualRegions.length),
      candidateRecall: ratio(recalled.length, positives.length),
      selection: ratio(
        recalled.filter((x) => x.picked).length,
        recalled.length,
      ),
      mapping: ratio(
        picked.filter(
          (x) => x.actual!.length === 1 && x.actual![0].key === x.expected!.key,
        ).length,
        picked.length,
      ),
      joint: ratio(count(cases, 'correct'), positives.length),
      excluded: count(cases, 'excluded'),
      wrong: count(cases, 'wrong'),
      missing: count(cases, 'missing'),
      review: count(cases, 'review'),
    },
  };
}

/** 单独核对区域结构、自动填写、额外输出和需确认的候选集合。 */
export function scoreLayouts(report: Report, cards: Card[]) {
  const cases = cards.map((c) => {
    const regions = report.regions.filter((r) => r.sheet === c.name);
    const actualRegions = regions.map((r) => [r.range, r.axis ?? r.kind]);
    const drafts = report.drafts.filter((d) =>
      d.sourceRecordId.startsWith(c.name + '!'),
    );
    const actual = drafts.flatMap((d) =>
      Object.entries(d.fields).map(([key, value]) => [
        d.sourceRecordId.slice(c.name.length + 1),
        key,
        value,
        d.sources[key as FieldKey]!.valueRef,
      ]),
    );

    const equal = (a: unknown, b: unknown) =>
      JSON.stringify(a) === JSON.stringify(b);
    const automatic = c.auto.map((expected) => ({
      expected,
      correct: actual.some((item) => equal(expected, item)),
    }));

    const unexpected = actual.filter(
      (item) => !c.auto.some((expected) => equal(expected, item)),
    );
    const confirmations = (c.review ?? []).map((expected) => {
      if ('range' in expected) {
        const regionId = c.name + '!' + expected.range;
        return {
          expected,
          recalled:
            regions.some((r) => r.id === regionId && r.kind === 'unknown') &&
            report.issues.some(
              (i) => i.regionId === regionId && i.code === expected.reason,
            ) &&
            !drafts.length,
        };
      }

      const id = c.name + '!' + expected.record;
      const source = report.records
        .find((r) => r.id === id)
        ?.fields.find((f) => f.labelRefs.includes(expected.label));

      const draft = drafts.find((d) => d.sourceRecordId === id);
      const options =
        source?.candidates
          ?.filter((x) => !x.missing)
          .map((x) => x.id)
          .sort() ?? [];

      return {
        expected,
        options,
        recalled:
          source?.status === 'review' &&
          source.reason === expected.reason &&
          draft?.issues.some(
            (i) => i.field === expected.key && i.refs?.includes(expected.label),
          ) &&
          !Object.hasOwn(draft.fields, expected.key) &&
          equal(options, expected.options),
      };
    });

    return {
      sheet: c.name,
      expectedRegions: c.regions,
      actualRegions,
      regionsCorrect: equal(actualRegions, c.regions),
      automatic,
      confirmations,
      unexpected,
    };
  });

  const auto = cases.flatMap((c) => c.automatic),
    review = cases.flatMap((c) => c.confirmations);
  return {
    summary: {
      sheets: cases.length,
      correctLayouts: cases.filter((c) => c.regionsCorrect).length,
      expectedAuto: auto.length,
      correctAuto: auto.filter((c) => c.correct).length,
      expectedConfirmation: review.length,
      recalledConfirmation: review.filter((c) => c.recalled).length,
      unexpectedFills: cases.flatMap((c) => c.unexpected).length,
    },
    cases,
  };
}

/** 每张标签专项表只统计预先指定的目标字段。 */
export function scoreProbes(report: Report, items: Probe[]) {
  const cases = items.map(({ sheet, label, key, value, layout }) => {
    const [record, labelRef, valueRef] =
      layout === 'form'
        ? ['A1:D1:form', 'C1', 'D1']
        : layout === 'column'
          ? ['A1:B3:2', 'A3', 'B3']
          : ['A1:C2:2', 'C1', 'C2'];

    const id = sheet + '!' + record;
    const draft = report.drafts.find((d) => d.sourceRecordId === id);
    const output = Object.entries(draft?.sources ?? {}).find(([, s]) =>
      s.labelRefs.includes(labelRef),
    );

    const actual = output?.[0] ?? null;
    const correct =
      !!key &&
      key === actual &&
      draft!.fields[key] === value &&
      output![1].valueRef === valueRef &&
      output![1].sheet === sheet;

    const review =
      !output &&
      !!draft?.issues.some(
        (i) =>
          i.ref === valueRef ||
          i.refs?.includes(labelRef) ||
          i.code === 'duplicate_field',
      );

    const excluded = report.records
      .find((r) => r.id === id)
      ?.fields.find((f) => f.labelRefs.includes(labelRef))?.exclusion;

    const status = correct
      ? 'correct'
      : output
        ? 'wrong'
        : excluded && !key
          ? 'excluded'
          : review
            ? 'review'
            : 'missing';

    return {
      sheet,
      label,
      key,
      value,
      actual,
      status,
      labelRef,
      valueRef,
      layout: layout ?? 'row',
    };
  });

  const auto = cases.filter((c) => c.key),
    hold = cases.filter((c) => !c.key);
  const correct = auto.filter((c) => c.status === 'correct').length;
  const filled = cases.filter((c) => c.actual).length;
  return {
    summary: {
      auto: auto.length,
      correct,
      autoRate: correct / auto.length,
      filled,
      precision: filled ? correct / filled : null,
      expectedHold: hold.length,
      held: hold.filter((c) => c.status === 'review' || c.status === 'excluded')
        .length,
      excluded: hold.filter((c) => c.status === 'excluded').length,
      wrong: cases.filter((c) => c.status === 'wrong').length,
      missing: cases.filter((c) => c.status === 'missing').length,
      review: cases.filter((c) => c.status === 'review').length,
    },
    cases,
  };
}

/** 演示样例的值和来源格分别判定，避免等额数据串行后仍算正确。 */
export function evaluate(
  report: Report,
  expected: [string, FieldKey, Value, string][],
) {
  const byId = new Map(report.drafts.map((d) => [d.sourceRecordId, d]));
  let values = 0,
    refs = 0,
    both = 0;

  const failures = [];

  for (const [id, key, value, ref] of expected) {
    const record = byId.get(id);
    const v = Object.is(record?.fields[key], value),
      r = record?.sources[key]?.valueRef === ref;
    values += Number(v);
    refs += Number(r);
    both += Number(v && r);
    if (!v || !r)
      failures.push({
        id,
        key,
        expectedValue: value,
        expectedRef: ref,
        actualValue: record?.fields[key],
        actualRef: record?.sources[key]?.valueRef,
      });
  }

  return { checked: expected.length, values, refs, both, failures };
}

/** 主集按字段验收，结构和标签专项单独计分，避免重复计算。 */
export function assess(
  report: Report,
  truth: AcceptanceTruth,
  sheetCount: number,
) {
  const main = score(report, truth.main);
  const baseline = score(report, truth.test);
  const dev = score(report, truth.dev);
  const layout = scoreLayouts(report, truth.layouts);
  const labels = scoreProbes(report, truth.labels);
  const { cases, summary: s } = main;

  // 按预期动作和实际状态交叉统计，区分应自动填写和应交给用户的字段。
  const count = (expectation: string, status: string) =>
    cases.filter((c) => c.expectation === expectation && c.status === status)
      .length;
  const summary = {
    sheets: sheetCount,
    main: {
      sheets: new Set(truth.main.map((t) => t.sheet)).size,
      regions: s.regionRecall,
      expectedAuto: s.autoCorrect.total,
      filled: cases.reduce((n, c) => n + (c.actual?.length ?? 0), 0),
      correct: s.autoCorrect.hits,
      wrong: s.wrong,
      missing: count('auto', 'missing'),
      expectedConfirm: s.confirmationRecall.total,
      recalled: s.confirmationRecall.hits,
      expectedExclude: cases.filter((c) => c.expectation === 'exclude').length,
      excluded: count('exclude', 'excluded'),
      silentExclusions: count('exclude', 'empty'),
      review: s.review,
      autoReview: count('auto', 'review'),
      excludeReview: count('exclude', 'review'),
      falseExclusions: cases.filter(
        (c) => c.exclusion && c.expectation !== 'exclude',
      ).length,
      candidateRecall: s.candidateRecall,
      mapping: s.mapping,
    },
    layout: layout.summary,
    labels: labels.summary,
    baseline: [dev, baseline].map(({ summary: x }) => ({
      auto: x.autoCorrect,
      wrong: x.wrong,
      missing: x.missing,
      confirmation: x.confirmationRecall,
    })),
    issues: {
      region: report.issues.length,
      records: report.drafts.reduce((n, d) => n + d.issues.length, 0),
    },
  };

  // 分别检查错填、漏填和复核召回，避免总填写量掩盖错误。
  const failures = [];

  for (const result of [main, baseline, dev]) {
    const m = result.summary;
    if (
      m.wrong ||
      m.missing ||
      m.regionRecall.hits !== m.regionRecall.total ||
      m.regionPrecision.hits !== m.regionPrecision.total ||
      m.confirmationRecall.hits !== m.confirmationRecall.total ||
      result.cases.some(
        (c) =>
          (c.exclusion && c.expectation !== 'exclude') ||
          (c.expectation === 'exclude' && c.status === 'empty'),
      )
    )
      failures.push('字段、区域或必要确认未通过 ' + result.regions[0].sheet);
  }

  const l = layout.summary;
  if (
    l.correctLayouts !== l.sheets ||
    l.unexpectedFills ||
    l.correctAuto !== l.expectedAuto ||
    l.recalledConfirmation !== l.expectedConfirmation
  )
    failures.push('结构回归未通过');
  if (labels.summary.wrong || labels.summary.missing)
    failures.push('标签回归未通过');

  return { summary, failures, main, baseline, dev, layout, labels };
}
