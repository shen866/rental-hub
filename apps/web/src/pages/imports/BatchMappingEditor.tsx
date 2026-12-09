import { useState } from 'react';
import { Button, Toast } from 'antd-mobile';
import {
  migrationSheets,
  useMigrationImportsControllerSaveMapping,
  type WorkbookReviewDto,
  type SourceSheetDto,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import styles from './BatchMappingEditor.module.css';

function selectTarget(sheet: SourceSheetDto, target: string) {
  return {
    name: sheet.name,
    target,
    fields:
      sheet.suggestions.find((item) => item.target === target)?.fields ?? [],
  };
}

/** 校验目标表及必填字段；留空的列在解析时跳过。 */
function mappingIssue(sheets: ReturnType<typeof selectTarget>[]) {
  const targets = new Set<string>();
  for (const sheet of sheets) {
    if (!sheet.target) continue;
    const definition = migrationSheets.find(({ key }) => key === sheet.target);
    if (!definition) return `请选择「${sheet.name}」的用途`;
    if (targets.has(sheet.target))
      return `多张表对应「${definition.title}」，请选择一张或先合并`;
    targets.add(sheet.target);
    const fields = sheet.fields.filter(Boolean);
    if (new Set(fields).size !== fields.length)
      return `「${sheet.name}」有多列对应同一字段`;
    const missing = definition.fields.filter(
      ({ field, required }) => required && !fields.includes(field),
    );
    if (missing.length)
      return `「${sheet.name}」还需映射：${missing.map(({ label }) => label).join('、')}`;
  }
  return targets.size ? '' : '请至少选择一张工作表';
}

/** 在同一批次内查看或编辑持久化映射，保存时从原文件重建全部解析行。 */
export default function BatchMappingEditor({
  batchId,
  updatedAt,
  review,
  editable,
  onSaved,
}: {
  batchId: string;
  updatedAt: string;
  review: WorkbookReviewDto;
  editable: boolean;
  onSaved: () => Promise<void>;
}) {
  const [original] = useState({ updatedAt, review });
  const [sheets, setSheets] = useState(original.review.mapping);
  const save = useMigrationImportsControllerSaveMapping({
    mutation: {
      onSuccess: async () => {
        await onSaved();
        Toast.show({ icon: 'success', content: '已保存映射并重新解析' });
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const pending = save.isPending;
  const issue = mappingIssue(sheets);
  const dirty =
    JSON.stringify(sheets) !== JSON.stringify(original.review.mapping);
  function changeTarget(index: number, source: SourceSheetDto, target: string) {
    setSheets((current) =>
      current.map((sheet, i) =>
        i === index ? selectTarget(source, target) : sheet,
      ),
    );
  }

  function changeField(sheetIndex: number, column: number, field: string) {
    setSheets((current) => {
      const sheet = current[sheetIndex];
      const fields = [...sheet.fields];
      fields[column] = field;
      return current.map((entry, i) =>
        i === sheetIndex ? { ...sheet, fields } : entry,
      );
    });
  }

  return (
    <div className={styles.panel}>
      <header className={styles.toolbar}>
        <h2>字段映射</h2>
      </header>
      {editable && (
        <p className={styles.saveHint}>
          保存后会从原文件重新生成全部记录，覆盖本批次手工修改的行。
        </p>
      )}
      {sheets.map((sheet, i) => {
        const source = original.review.sheets[i];
        const definition = migrationSheets.find(
          ({ key }) => key === sheet.target,
        );
        const recognized = migrationSheets.find(
          ({ key }) => key === source.suggestedTarget,
        );
        const layout =
          source.layout === 'detail'
            ? '详情'
            : source.layout === 'list'
              ? '列表'
              : '';
        const recognizedType = recognized
          ? layout
            ? recognized.rowLabel + layout
            : recognized.title
          : layout
            ? `台账待确认 · ${layout}`
            : '待确认';
        const suggestedFields = source.suggestions.find(
          (item) => item.target === sheet.target,
        )?.fields;
        return (
          <details className={styles.section} key={sheet.name}>
            <summary>
              {sheet.name}
              <span className="ml-2 text-ui-meta font-normal text-muted">
                识别类型：{recognizedType}
              </span>
              {sheet.target !== source.suggestedTarget && (
                <span className="ml-2 text-ui-meta font-normal">
                  当前用途：{definition?.title ?? '跳过整张表'}
                </span>
              )}
            </summary>
            <label className={styles.mapping}>
              <span>导入用途</span>
              <select
                value={sheet.target}
                disabled={!editable || pending}
                aria-label={`${sheet.name}的用途`}
                onChange={(e) => changeTarget(i, source, e.target.value)}
              >
                <option value="">跳过整张表</option>
                {migrationSheets.map(({ key, title }) => (
                  <option key={key} value={key}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
            {definition &&
              source.headers.map((header, c) => {
                const suggested = suggestedFields?.[c];
                const systemField =
                  suggested &&
                  suggested !== 'apartmentCode' &&
                  !definition.fields.some((col) => col.field === suggested);
                return (
                  <label key={c} className={styles.mapping}>
                    <span>
                      {header || `无表头（第 ${c + 1} 列）`}
                      {source.samples[c] && <small>{source.samples[c]}</small>}
                    </span>
                    <select
                      disabled={!editable || pending}
                      value={sheet.fields[c]}
                      onChange={(e) => changeField(i, c, e.target.value)}
                    >
                      <option value="">不导入此列</option>
                      {definition.fields.map(({ field, label, required }) => (
                        <option key={field} value={field}>
                          {label}
                          {required ? ' *' : ''}
                        </option>
                      ))}
                      <option value="apartmentCode">公寓编号</option>
                      {systemField && (
                        <option value={suggested}>{header}（系统字段）</option>
                      )}
                    </select>
                  </label>
                );
              })}
          </details>
        );
      })}
      {issue && <p role="status">{issue}</p>}
      {editable && (
        <Button
          size="middle"
          block
          color="primary"
          disabled={
            !!issue || pending || (!dirty && !original.review.issues.length)
          }
          loading={pending}
          onClick={() =>
            save.mutate({
              batchId,
              data: {
                updatedAt: original.updatedAt,
                digest: original.review.digest,
                sheets,
              },
            })
          }
        >
          保存并重新解析
        </Button>
      )}
    </div>
  );
}
