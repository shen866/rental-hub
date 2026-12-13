/** 使用正式工作线程与业务放行器。只核对可观察的来源真值，不连接数据库。 */
import { createHash } from 'node:crypto';
import { batches, prepare, validate } from './blind.ts';
import { ambiguityCases } from '../data/ambiguity.ts';
import { XLSX } from '../core/01-workbook.ts';
import { recognize } from '../../dist/modules/imports/smart/reader.js';
import { decideReview } from '../../dist/modules/imports/smart/decision.js';

const contains = (b, ref) => {
  const { r, c } = XLSX.utils.decode_cell(ref);
  return b.s.r <= r && b.e.r >= r && b.s.c <= c && b.e.c >= c;
};
// 新变体按顺序取样，只根据已有结构签名去重，选样不读取预测。
function freshCases() {
  const seen = new Set(
    batches.flatMap((b) => prepare(b).inputs.map((i) => i.shape)),
  );
  const batch = batches.at(-1),
    result = [];
  for (const family of batch.families) {
    let count = 0;
    for (let variant = 10000; count < 20; variant++) {
      if (variant >= 15000) throw Error('未获得足够独立变体 ' + family);
      const s = batch.build(family, variant),
        signature = validate(s);
      if (seen.has(signature)) continue;
      seen.add(signature);
      result.push(() => batch.build(family, variant));
      count++;
    }
  }
  return result;
}
const fresh = process.argv.includes('--fresh');
for (const batch of fresh ? [null] : [...batches, null]) {
  const data = batch && prepare(batch);
  if (data && data.digest !== batch.input) throw Error('输入摘要不一致');
  const samples = data
    ? data.inputs.map((i) => () => {
        const sample = batch.build(i.family, i.variant);
        if (createHash('sha256').update(sample.bytes).digest('hex') !== i.xlsx)
          throw Error('工作簿变化');
        return sample;
      })
    : fresh
      ? freshCases()
      : Array.from(ambiguityCases(), (s) => () => s);
  const counts = {
    books: 0,
    eligible: 0,
    released: 0,
    correct: 0,
    wrong: 0,
    mixed: 0,
    needs: 0,
    recalled: 0,
    bypass: 0,
    silent: 0,
    notified: 0,
    excluded: 0,
    over: 0,
    under: 0,
    regionReviews: 0,
    fieldReviews: 0,
    unresolved: 0,
  };
  const families = {};
  const start = performance.now();
  for (const build of samples) {
    const sample = build(),
      smart = await recognize(sample.bytes),
      sheet = smart.sheets[0];
    decideReview(smart);
    counts.books++;
    const detected = sheet.regions.map((r) => XLSX.utils.decode_range(r.range));
    const parts = sample.boxes.map((b) =>
      detected.map((d) =>
        sample.marks.some((m) =>
          [m.label, ...m.refs].some((r) => contains(b, r) && contains(d, r)),
        ),
      ),
    );
    counts.over += parts.filter((p) => p.filter(Boolean).length > 1).length;
    counts.under += detected.filter(
      (_, i) => parts.filter((p) => p[i]).length > 1,
    ).length;
    const outputs = [];
    for (const region of sheet.regions) {
      if (region.issue) counts.regionReviews++;
      for (const record of region.records) {
        const mapped = record.fields.map((f) => ({
          f,
          m: sample.marks.find(
            (m) => f.labels.includes(m.label) && m.refs.includes(f.ref),
          ),
        }));
        const mixed =
          new Set(mapped.flatMap((x) => (x.m ? [x.m.record] : []))).size > 1;
        for (const { f, m } of mapped) {
          if (f.status !== 'auto_accepted') {
            if (!region.issue) counts.fieldReviews++;
            continue;
          }
          outputs.push(m);
          counts.released++;
          if (mixed) counts.mixed++;
          if (
            !mixed &&
            m?.action === 'auto' &&
            f.selected === m.key &&
            f.normalized === String(m.value) &&
            outputs.indexOf(m) === outputs.length - 1
          )
            counts.correct++;
          else {
            counts.wrong++;
            if (counts.wrong <= 3)
              console.error('wrong', sample.family, sample.variant, f, m);
          }
        }
      }
    }
    counts.unresolved += sheet.cells.filter(
      (c) => c.status === 'unresolved',
    ).length;
    counts.excluded += sheet.cells.filter(
      (c) => c.status === 'excluded',
    ).length;
    for (const m of sample.marks) {
      if (m.action === 'confirm') {
        counts.needs++;
        if (outputs.includes(m)) counts.bypass++;
        else if (
          sheet.regions.some((r) =>
            r.records.some((rec) =>
              rec.fields.some(
                (f) =>
                  f.labels.includes(m.label) &&
                  f.code &&
                  m.refs.every((ref) => f.candidates.includes(ref)),
              ),
            ),
          )
        )
          counts.recalled++;
      }
      if (m.action !== 'auto') continue;
      counts.eligible++;
      const family = (families[sample.family] ??= { correct: 0, held: {} });
      if (outputs.includes(m)) {
        family.correct++;
        continue;
      }
      const region = sheet.regions.find((r) =>
        m.refs.every((ref) => contains(XLSX.utils.decode_range(r.range), ref)),
      );
      const field = region?.records
        .flatMap((r) => r.fields)
        .find(
          (f) =>
            f.labels.includes(m.label) &&
            m.refs.every((ref) => f.candidates.includes(ref)),
        );
      const reason = region?.issue
        ? 'region:' + (region.reasons.join('+') || 'target')
        : (field?.code ?? 'unexplained');
      family.held[reason] = (family.held[reason] ?? 0) + 1;
      const notice =
        sheet.regions.some((r) =>
          r.records.some((rec) =>
            rec.fields.some(
              (f) =>
                f.code &&
                f.labels.includes(m.label) &&
                m.refs.every((ref) => f.candidates.includes(ref)),
            ),
          ),
        ) ||
        m.refs.every((ref) =>
          sheet.cells.some(
            (c) =>
              c.ref === ref &&
              ['unresolved', 'review_required', 'blocked'].includes(c.status),
          ),
        );
      if (notice) counts.notified++;
      else {
        counts.silent++;
        if (counts.silent <= 3)
          console.error('silent', sample.family, sample.variant, m);
      }
    }
  }
  console.log(
    JSON.stringify({
      name: batch?.name ?? (fresh ? 'fresh-v3' : 'ambiguity'),
      ...counts,
      families,
      coverage: counts.correct / counts.eligible,
      ms: Math.round(performance.now() - start),
      maxRSS: process.resourceUsage().maxRSS,
    }),
  );
  if (
    counts.wrong ||
    counts.silent ||
    counts.bypass ||
    counts.needs !== counts.recalled ||
    !counts.correct
  )
    process.exitCode = 1;
}
