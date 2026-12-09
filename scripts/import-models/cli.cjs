const { createRequire } = require('node:module');
const api = createRequire(require.resolve('../../apps/api/package.json'));
const xlsx = api('xlsx');
const { predictSheet, predictFields } = require('./predict.cjs');
const [mode, arg, ...headers] = process.argv.slice(2);

if (mode === 'sheet' && arg && !headers.length) {
  const book = xlsx.readFile(arg, { sheetRows: 48 });
  for (const name of book.SheetNames) {
    const rows = xlsx.utils.sheet_to_json(book.Sheets[name], {
      header: 1,
      blankrows: true,
      raw: true,
    });
    console.log(name + '\t' + predictSheet(name, rows));
  }
} else if (mode === 'fields' && arg && headers.length) {
  const { routeWorkbook } = api(
    './dist/modules/imports/parsers/workbook-routing',
  );
  const book = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(
    book,
    xlsx.utils.aoa_to_sheet([headers]),
    '来源表',
  );
  const preview = routeWorkbook(book, Buffer.alloc(0)).preview.sheets[0];
  const target = preview.suggestions.find((entry) => entry.target === arg);
  if (!target) throw new Error('未知目标台账：' + arg);
  console.log(
    JSON.stringify(predictFields(arg, headers, target.fields), null, 2),
  );
} else {
  console.error(
    '用法：node scripts/import-models/cli.cjs sheet 文件.xlsx | fields 台账键 列名…',
  );
  process.exitCode = 2;
}
