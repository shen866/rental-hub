import * as api from '@rental-hub/api-client';
import { useSearchParams } from 'react-router-dom';
import { Notice } from '../../components/business';
import { Button, Disclosure } from '../../components/ui';
import { Editor } from './Editor';
import { cell, getSheetRows, rowValues } from './rows';

/** 异常、警告和记录共享原表行号，刷新后仍可定位。 */
export function Records({ id, b }: { id: string; b: api.BatchReviewDto }) {
  const [params, set] = useSearchParams();
  const edit = (sheet = '', line = '') =>
    set({ apt: id, batch: b.id, sheet, line }, { replace: true });
  const editable = b.status === 'PENDING';
  const current = api.migrationSheets.find(
    (s) => s.key === params.get('sheet'),
  );
  const line = params.get('line');
  const row =
    current &&
    getSheetRows(b.rows, current.key).find((r) => String(r.rowNumber) === line);
  if (editable && current && (row || line === 'new'))
    return (
      <Editor id={id} b={b} sheet={current} row={row} done={() => edit()} />
    );
  return (
    <>
      {[...(b.errors ?? []), ...(b.warnings ?? [])].map((issue, i) => {
        const sheet = api.migrationSheets.find((s) => s.key === issue.sheet);
        const message =
          (sheet?.title ?? '台账') +
          ' · 第 ' +
          cell(issue.rowNumber ?? '—') +
          ' 行 · ' +
          cell(issue.message ?? '请核对');
        return editable && sheet && issue.rowNumber ? (
          <Button
            key={i}
            appearance="soft"
            onClick={() => edit(sheet.key, cell(issue.rowNumber))}
          >
            {message}
          </Button>
        ) : (
          <Notice key={i} message={message} />
        );
      })}
      {api.migrationSheets.map((s) => {
        const rows = getSheetRows(b.rows, s.key);
        return (
          <Disclosure
            card
            key={s.key}
            summary={s.title + ' · ' + rows.length + ' 行'}
          >
            {editable && (
              <Button appearance="soft" onClick={() => edit(s.key, 'new')}>
                新增{s.rowLabel}
              </Button>
            )}
            {rows.map((r) => {
              const values = rowValues(r);
              return (
                <Disclosure
                  key={r.rowNumber}
                  summary={
                    '第 ' +
                    r.rowNumber +
                    ' 行 · ' +
                    cell(values.roomNo ?? values.apartmentName ?? s.rowLabel)
                  }
                >
                  {s.fields.map(
                    (d) =>
                      values[d.field] != null && (
                        <p key={d.field}>
                          {d.label} · {cell(values[d.field])}
                        </p>
                      ),
                  )}
                  {editable && (
                    <Button onClick={() => edit(s.key, String(r.rowNumber))}>
                      编辑记录
                    </Button>
                  )}
                </Disclosure>
              );
            })}
          </Disclosure>
        );
      })}
    </>
  );
}
