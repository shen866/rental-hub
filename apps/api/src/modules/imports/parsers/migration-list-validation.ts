import { openingBillChoices } from '../../../shared/opening-bill-categories';
import {
  MAX_IMPORT_ROWS,
  type ImportColumnDescriptor,
} from '../types/history-row.type';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { write } from 'xlsx-js-style';
import { utils, type WorkBook, type WorkSheet } from 'xlsx';
import { choicesForField } from '../sheets/import-choices';

type ListRule = { address: string; formula: string };

export function registerImportChoices(
  sheet: WorkSheet,
  field: string,
  address: string,
) {
  const choices = choicesForField(field);
  if (!choices) return;
  const rules = (sheet['!importLists'] ??= []) as ListRule[];
  rules.push({
    address,
    formula: `"${choices.join(',')}"`,
  });
}

/** 在账单表末尾的隐藏列保存候选项；相对行引用使每行独立跟随收付方向。 */
export function registerBillTypeChoices(
  sheet: WorkSheet,
  columns: ImportColumnDescriptor[],
  firstData: number,
) {
  const typeIndex = columns.findIndex(({ field }) => field === 'billType');
  if (typeIndex < 0) return;
  const direction = utils.encode_col(
    columns.findIndex(({ field }) => field === 'direction'),
  );
  const type = utils.encode_col(typeIndex);
  const ranges = Object.values(openingBillChoices).map((choices, index) => {
    const c = columns.length + index;
    const col = utils.encode_col(c);
    utils.sheet_add_aoa(
      sheet,
      choices.map((choice) => [choice]),
      { origin: { r: firstData - 1, c } },
    );
    sheet['!cols']![c] = { hidden: true };
    return `$${col}$${firstData}:$${col}$${choices.length + firstData - 1}`;
  });
  const blank = `$${utils.encode_col(columns.length)}$1`;
  const rules = sheet['!importLists'] as ListRule[];
  rules.push({
    address: `${type}${firstData}:${type}${firstData + MAX_IMPORT_ROWS - 1}`,
    formula: `IF($${direction}${firstData}="应收",${ranges[0]},IF($${direction}${firstData}="应付",${ranges[1]},${blank}))`,
  });
}

function listValidationXml({ address, formula }: ListRule) {
  const expression = formula.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  return `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" error="请从下拉列表中选择" sqref="${address}"><formula1>${expression}</formula1></dataValidation>`;
}

/** 样式写入库不输出数据验证；在其生成的工作表 XML 中插入 Excel 原生列表规则。 */
export function writeMigrationWorkbook(book: WorkBook) {
  const files = unzipSync(
    write(book, { bookType: 'xlsx', type: 'buffer' }) as Buffer,
  );
  book.SheetNames.forEach((name, index) => {
    const rules = book.Sheets[name]['!importLists'] as ListRule[] | undefined;
    if (!rules?.length) return;
    const path = `xl/worksheets/sheet${index + 1}.xml`;
    const validations = `<dataValidations count="${rules.length}">${rules.map(listValidationXml).join('')}</dataValidations>`;
    files[path] = strToU8(
      strFromU8(files[path]).replace(
        /<ignoredErrors>|<\/worksheet>/,
        (end) => validations + end,
      ),
    );
  });
  return Buffer.from(zipSync(files));
}
