import process from 'node:process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deepStrictEqual, ok } from 'node:assert/strict';

const directory = new URL('../docs/', import.meta.url);
const manualFile = 'testing/manual.md';
const coverageFile = 'acceptance/coverage.md';
/**
 * @param {string} name
 */
const read = (name) => readFileSync(new URL(name, directory), 'utf8');
const check = process.argv[2] === '--check';
ok(process.argv.length === (check ? 3 : 2), '仅支持 --check 或无参数');

/**
 * @param {string} name
 */
function table(name) {
  return read(name)
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((field) => field.trim()),
    );
}

/**
 * @param {string} name
 * @param {number} width
 */
function rows(name, width) {
  /** @type {Map<string, string[]>} */
  const result = new Map();
  for (const fields of table(name)) {
    if (!/^[A-Z]+-\d+$/.test(fields[0])) continue;
    const [id] = fields;
    ok(
      fields.length === width && !result.has(id),
      `${name} 编号重复或列数异常 ${id}`,
    );
    result.set(id, fields);
  }
  ok(result.size, `${name} 未找到用例`);
  return result;
}

/**
 * @param {string} name
 * @param {string[][]} records
 */
function sync(name, records, quoteAll = false) {
  /**
   * @param {string} value
   */
  const encode = (value) =>
    quoteAll || /[",\r\n]/.test(value)
      ? '"' + value.replaceAll('"', '""') + '"'
      : value;
  const csv =
    '\uFEFF' +
    records.map((row) => row.map(encode).join(',')).join('\n') +
    '\n';
  if (check) ok(read(name) === csv, `${name} 需要重新生成`);
  else writeFileSync(new URL(name, directory), csv);
}

const cases = rows('acceptance/cases.md', 7);
const coverage = rows(coverageFile, 5);
deepStrictEqual([...cases.keys()].sort(), [...coverage.keys()].sort());
const runs = [
  '用例编号,故事,优先级,数据组,阶段,前置与操作,预期结果,候选版本,环境,角色,设备或变体,轮次,执行人,执行时间,状态,实际结果,证据位置,缺陷号,复核人,例外依据'.split(
    ',',
  ),
];
const details = [
  '编号,故事,优先级,操作场景,覆盖,已有断言与需补内容,测试依据'.split(','),
];
const stages = new Map([
  ['UI', '业务'],
  ['YEAR', '业务'],
  ['UAT', '业务'],
  ['PILOT', '试点'],
]);
for (const [id, story, priority, group, action, expected] of cases.values()) {
  const [, level, status, gap, links] = coverage.get(id);
  ok(priority === level, `${id} 优先级不一致`);
  const evidence = links.replace(
    /\[[^\]]*\]\(\.\.\/\.\.\/([^#)]+)#L(\d+)\)/g,
    '$1:$2',
  );
  const stage = stages.get(id.split('-')[0]) ?? '技术';
  runs.push([
    id,
    story,
    priority,
    group,
    stage,
    action,
    expected,
    '',
    '',
    '',
    '',
    '1',
    '',
    '',
    '待测',
    '',
    '',
    '',
    '',
    '',
  ]);
  details.push([id, story, priority, action, status, gap, evidence]);
}

/**
 * @param {string} label
 * @param {string[][]} rows
 * @param {number} column
 * @param {string[]} categories
 * @param {string[]} expected
 */
function checkCounts(label, rows, column, categories, expected) {
  const counts = categories.map(
    (category) => rows.filter((row) => row[column] === category).length,
  );
  deepStrictEqual(
    [...counts, rows.length],
    expected.map(Number),
    label + ' 统计不一致',
  );
}

const manualText = read(manualFile);
const modules = readdirSync(new URL('testing/manual/', directory)).filter(
  (name) => name.endsWith('.md'),
);
const indexed = new Set();
for (const line of manualText.split('\n')) {
  if (!line.startsWith('- [')) continue;
  const match = line.match(
    /^- \[([A-Z]+) .+（共 (\d+) 条，P0 (\d+) 条，P1 (\d+) 条，新增 (\d+) 条，修订 (\d+) 条，沿用 (\d+) 条）$/,
  );
  ok(match, '功能索引格式异常 ' + line);
  const [, group, total, p0, p1, added, revised, retained] = match;
  const filename = group.toLowerCase() + '.md';
  ok(
    line.includes('](manual/' + filename + ')') && !indexed.has(filename),
    group,
  );
  indexed.add(filename);
  const manual = new Map();
  for (const paragraph of read('testing/manual/' + filename).split(/\n\n+/)) {
    if (!paragraph.startsWith('**')) continue;
    const [title, precondition, steps, expected] = paragraph.split('\n');
    const match = title.match(
      /^\*\*([A-Z]+-\d+) .+\*\*　(P[01]) · (?:常规|协同) · (新增|修订|沿用)\\$/,
    );
    ok(
      match &&
        precondition?.startsWith('**前置条件**　') &&
        steps?.startsWith('**操作步骤**　') &&
        expected?.startsWith('**预期结果**　'),
      '手工用例格式异常 ' + title,
    );
    const [, id, priority, change] = match;
    ok(id.startsWith(group + '-'), '手工用例模块不符 ' + id);
    ok(!manual.has(id), '手工用例编号重复 ' + id);
    manual.set(id, [id, priority, change]);
  }
  const items = [...manual.values()];
  ok(items.length, group);
  checkCounts(
    group,
    items,
    2,
    ['新增', '修订', '沿用'],
    [added, revised, retained, total],
  );
  checkCounts(group, items, 1, ['P0', 'P1'], [p0, p1, total]);
}
deepStrictEqual(indexed, new Set(modules));

const groups = new Set([...coverage.keys()].map((id) => id.split('-')[0]));
const summary = new Map(
  table(coverageFile)
    .filter((row) => row.length === 6)
    .map(([label, ...counts]) => [label, counts]),
);
for (const label of ['P0', 'P1', '总计', ...groups]) {
  const items = [...coverage.values()].filter(
    ([id, priority]) =>
      label === '总计' || priority === label || id.startsWith(label + '-'),
  );
  ok(summary.has(label), label);
  checkCounts(
    label,
    items,
    2,
    ['完整', '部分', '未见', '人工'],
    summary.get(label),
  );
}

sync('acceptance/templates/runs.csv', runs);
sync('acceptance/templates/coverage.csv', details, true);
