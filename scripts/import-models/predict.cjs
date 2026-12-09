// v1 推理契约：前 48 × 48 个单元格、中文租赁词和字符 1–3 gram。
const weights = require('./weights-v1.json');
if (weights.version !== 1) throw new Error('不支持的导入模型格式');

function terms(value) {
  if (typeof value !== 'string') return [];
  const text = value.normalize('NFKC').trim();
  return Array.from(text).length <= 48
    ? weights.terms.filter((word) => text.includes(word))
    : [];
}

/** 保留原始行列位置，按训练契约提取词汇、布局密度和相邻行的类型变化。 */
function sheetFeatures(name, rows) {
  const sample = rows.slice(0, 48).map((row) => Array.from(row.slice(0, 48)));
  const words = new Set();
  const hits = [];
  const active = [];
  for (const row of sample) {
    const types = row
      .map((x) =>
        x == null || x === '' ? 'e' : typeof x === 'string' ? 's' : 'n',
      )
      .join('');
    if (/[sn]/.test(types)) active.push(types);
    const positions = [];
    row.forEach((value, col) => {
      const matched = terms(value);
      if (matched.length) positions.push(col);
      matched.forEach((word) => words.add(word));
    });
    hits.push(positions);
  }
  const height = Math.max(active.length, 1);
  const widths = active.map((r) => r.replaceAll('e', '').length);
  const width = Math.max(0, ...widths);
  const dense = hits.filter((r) => r.length >= 2).length;
  const shape = {
    two_col: Number(width === 2),
    header_only: Number(height === 1),
    long: Math.min(height / 12, 1),
    wide: Math.min(width / 10, 1),
    singleton_fraction: widths.filter((n) => n === 1).length / height,
    dense_label_fraction: dense / height,
    many_field_rows: Number(dense >= 2),
    left_label_fraction: hits.filter((r) => r[0] === 0).length / height,
    pair_label_fraction:
      hits.filter((r) => r.length === 1 && r[0] === 0).length / height,
    blank_fraction:
      (sample.length - active.length) / Math.max(1, sample.length),
    repeated_shape_fraction:
      active.filter((r, i) => i > 0 && r === active[i - 1]).length / height,
    numeric_row_fraction: active.filter((r) => r.includes('n')).length / height,
  };
  const title = terms(name);
  for (const key of weights.layout.features.filter((f) =>
    f.startsWith('title_'),
  )) {
    shape[key] = Number(title.includes(key.slice(6)));
  }
  return {
    text: [...title, ...title, ...[...words].sort()].join(' ') || '空',
    shape,
  };
}

/** 以 Unicode 码点构造字符 n-gram，使用训练时固定的 IDF 和 L2 归一化。 */
function tfidf(text, model) {
  const chars = Array.from(text.replace(/\s\s+/gu, ' '));
  const counts = new Map();
  for (let n = 1; n <= 3; n++) {
    for (let i = 0; i + n <= chars.length; i++) {
      const term = chars.slice(i, i + n).join('');
      counts.set(term, (counts.get(term) ?? 0) + 1);
    }
  }
  const values = model.features.map(
    (term, i) => (counts.get(term) ?? 0) * model.idf[i],
  );
  const norm = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0)) || 1;
  return values.map((v) => v / norm);
}

/** sklearn 二分类使用单个 logit；多分类使用 softmax，均取首个最高分类。 */
function classify(model, values) {
  const logits = model.weights.map((row, i) =>
    row.reduce((sum, w, j) => sum + w * values[j], model.bias[i]),
  );
  if (logits.length === 1) logits.unshift(0);
  const max = Math.max(...logits);
  const score =
    1 / logits.reduce((sum, logit) => sum + Math.exp(logit - max), 0);
  return { label: model.classes[logits.indexOf(max)], score };
}

function predictSheet(name, rows) {
  const { text, shape } = sheetFeatures(name, rows);
  const entity = classify(weights.entity, tfidf(text, weights.entity));
  const layout = classify(
    weights.layout,
    weights.layout.features.map((key) => shape[key]),
  );
  return entity.label + '.' + layout.label;
}

/** 保留产品规则，补充建议必须满足训练阈值，且同表没有重复目标。 */
function predictFields(target, headers, rules) {
  const model = weights.fields[target];
  const candidates = headers.map((h) =>
    classify(
      model,
      tfidf(
        h
          .normalize('NFKC')
          .toLowerCase()
          .replace(/[\s\u001c-\u001f\u0085]/gu, ''),
        model,
      ),
    ),
  );
  const eligible = candidates.map(({ label, score }, i) =>
    !rules[i] && score >= weights.threshold ? label : '',
  );
  const counts = new Map();
  for (const label of eligible) counts.set(label, (counts.get(label) ?? 0) + 1);
  const occupied = new Set(rules);
  return headers.map((header, i) => ({
    header,
    rule: rules[i] || null,
    model: candidates[i].label || null,
    score: candidates[i].score,
    suggested:
      rules[i] ||
      (counts.get(eligible[i]) === 1 && !occupied.has(eligible[i])
        ? eligible[i]
        : null) ||
      null,
  }));
}

module.exports = { predictSheet, predictFields };
