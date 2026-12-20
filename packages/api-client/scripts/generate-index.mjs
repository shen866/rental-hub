import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const generatedDir = join(import.meta.dirname, '../src/generated');

const tags = readdirSync(generatedDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'models')
  .map((entry) => entry.name)
  .sort();

// 两端编辑器与 Excel 模板使用同一份列定义。
const spec = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../../../apps/api/openapi.json'),
    'utf8',
  ),
);
const template = spec.paths['/api/v1/staff/imports/migration/template'].get;
const sheets = template['x-import-sheets'];
const fields = sheets.map(({ key, title, rowLabel, columns, sections }) => ({
  key,
  title,
  rowLabel,
  sections,
  fields: columns.map((column) => ({
    field: column.field,
    label: column.header,
    note: column.note,
    choices: column.choices,
    choicesByDirection: column.choicesByDirection,
    aliases: column.aliases,
    requiredForDirection: column.requiredForDirection,
    kind: column.date ? 'date' : column.numeric ? 'number' : 'text',
    required: Boolean(column.required),
  })),
}));
const keys = sheets.map((sheet) => JSON.stringify(sheet.key)).join(' | ');
writeFileSync(
  join(generatedDir, 'migration-sheets.ts'),
  `export type MigrationSheetKey = ${keys};
export const feeCategoryLabels = ${JSON.stringify(template['x-fee-categories'], null, 2)} as const;
export interface ImportFieldDef {
  field: string;
  label: string;
  note?: string;
  choices?: string[];
  choicesByDirection?: Record<'应收' | '应付', string[]>;
  aliases?: Record<string, string>;
  requiredForDirection?: '应收' | '应付';
  kind: 'date' | 'number' | 'text';
  required: boolean;
}
export function migrationFieldChoices(field: ImportFieldDef, direction: unknown) {
  if (!field.choicesByDirection) return field.choices;
  return direction === '应收' || direction === '应付' ? field.choicesByDirection[direction] : [];
}
export const migrationSheets: { key: MigrationSheetKey; title: string; rowLabel: string; sections: {title:string; note?:string; fields:string[]}[]; fields: ImportFieldDef[] }[] = ${JSON.stringify(fields, null, 2)};
`,
);

const requirements =
  spec.paths['/api/v1/staff/apartment-admin/team'].get[
    'x-permission-requirements'
  ];
writeFileSync(
  join(generatedDir, 'permission-selection.ts'),
  `const requirements: Record<string, string[]> = ${JSON.stringify(requirements, null, 2)};
export function includePermissionRequirements(selected: string[]) {
  return [...new Set(selected.flatMap(code => [code, ...(requirements[code] ?? [])]))];
}
`,
);

const lines = tags.map((tag) => `export * from './generated/${tag}/${tag}';`);
lines.push(`export * from './generated/models';`);
lines.push(`export * from './generated/permission-selection';`);
lines.push(
  `export { ApiError, withBase } from './custom-instance';
export { bindBusiness } from './custom-instance';
export { bindAccount, readAuthenticatedFile } from './custom-instance';`,
);
lines.push(`export * from './generated/migration-sheets';`);
lines.push(`export * from './operating-session';`);
lines.push(`export * from './status-tone';`);
lines.push(`export * from './room-layout';`);
lines.push(`export * from './expense-labels';`);
lines.push(`export * from './bill-labels';`);
lines.push(`export * from './bill-void';`);
lines.push(`export * from './bill-adjustments';`);
lines.push(`export * from './bill-query-invalidation';`);
lines.push(`export * from './work-order-workflow';`);

writeFileSync(
  join(import.meta.dirname, '../src/index.ts'),
  `${lines.join('\n')}\n`,
);
console.log(`index.ts 已更新（${tags.length} 个 tag）`);
