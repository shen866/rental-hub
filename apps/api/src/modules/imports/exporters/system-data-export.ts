import type { ExportSheetSpec } from '../parsers/history-excel.parser';

export type SystemExportData = Record<string, object[]>;

function isScalar(value: unknown) {
  return (
    value === null ||
    value === undefined ||
    value instanceof Date ||
    typeof value !== 'object'
  );
}

/** 每个领域一张表，标量直接展开，关联对象保留 JSON，确保导出字段不遗漏。 */
export const buildSystemExportSheets = (
  data: SystemExportData,
): ExportSheetSpec[] =>
  Object.entries(data).map(([name, rows]) => {
    const scalarKeys = [
      ...new Set(
        rows.flatMap((row) =>
          Object.entries(row)
            .filter(([, value]) => isScalar(value))
            .map(([key]) => key),
        ),
      ),
    ];
    return {
      name,
      headers: [...scalarKeys, 'relations'],
      rows: rows.map((row) => [
        ...scalarKeys.map((key) => {
          const value = (row as Record<string, unknown>)[key];
          return value instanceof Date
            ? value.toISOString()
            : (value as string | number);
        }),
        JSON.stringify(
          Object.fromEntries(
            Object.entries(row).filter(([, value]) => !isScalar(value)),
          ),
        ),
      ]),
    };
  });
