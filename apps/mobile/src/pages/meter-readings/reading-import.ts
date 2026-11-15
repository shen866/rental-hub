import type { MeterReadingTaskDto } from '@rental-hub/api-client';

export const IMPORT_COLUMNS = ['公寓', '房间', '月份', '水表读数', '电表读数'];
export const MAX_IMPORT_READINGS = 100;
export const IMPORT_TEMPLATE = `${IMPORT_COLUMNS.join(',')}\n百福公寓,101,2026-12,120,3500\n`;

/** 解析 CSV 引号、转义双引号和换行，同时支持表格粘贴的制表符。 */
function parseTable(source: string) {
  const text = source.replace(/^\uFEFF/, '').trim();
  const separator = text.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else quoted = !quoted;
    } else if (!quoted && (char === separator || char === '\n')) {
      row.push(cell.trim());
      cell = '';
      if (char === '\n') {
        rows.push(row);
        row = [];
      }
    } else if (char !== '\r') cell += char;
  }
  if (quoted) throw new Error('引号未闭合，请检查导入格式');
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((cells) => cells.some(Boolean));
}

/** 将固定列记录精确匹配到唯一任务，保留每一行的校验错误。 */
export function matchReadingImport(
  source: string,
  tasks: MeterReadingTaskDto[],
) {
  const [header, ...rows] = parseTable(source);
  if (!header || header.join('|') !== IMPORT_COLUMNS.join('|')) {
    throw new Error(`表头必须为：${IMPORT_COLUMNS.join('、')}`);
  }
  if (!rows.length) throw new Error('请至少导入一条抄表记录');
  if (rows.length > MAX_IMPORT_READINGS)
    throw new Error(`一次最多导入 ${MAX_IMPORT_READINGS} 条记录`);
  const matched = rows.map((cells, index) => {
    const [apartment, room, month, water, power] = cells;
    const candidates = tasks.filter(
      (task) =>
        task.apartmentName === apartment &&
        task.roomNo === room &&
        task.month === month,
    );
    const task = candidates.length === 1 ? candidates[0] : undefined;
    let error: string | undefined;
    if (
      cells.length !== IMPORT_COLUMNS.length ||
      !apartment ||
      !room ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')
    )
      error = '请按模板填写公寓、房间和 YYYY-MM 月份';
    else if (
      ![water, power].every(
        (value) =>
          /^\d+(\.\d+)?$/.test(value) && Number.isFinite(Number(value)),
      )
    )
      error = '水电读数必须为非负数字，且均不能为空';
    else if (!task)
      error = candidates.length
        ? '存在多个同名任务，无法唯一匹配'
        : '未找到对应任务（已抄表或不在未来 60 天任务范围内）';
    return {
      line: index + 2,
      label: `${apartment} · ${room} · ${month}`,
      task,
      waterValue: Number(water),
      powerValue: Number(power),
      error,
    };
  });
  return matched.map((row) => ({
    ...row,
    error:
      row.error ??
      (row.task &&
      matched.filter((other) => other.task?.taskId === row.task?.taskId)
        .length > 1
        ? '同一任务重复导入，请只保留一条记录'
        : undefined),
  }));
}

/** 下载带 UTF-8 标记的固定格式模板，便于表格软件打开。 */
export function downloadReadingTemplate() {
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', IMPORT_TEMPLATE], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = '抄表记录模板.csv';
  link.click();
  URL.revokeObjectURL(url);
}
