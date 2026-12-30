import * as api from '@rental-hub/api-client';
import { useSearchParams } from 'react-router-dom';

import { Button, Disclosure } from '../../components/ui';
import { OperatingAction } from '../../components/business';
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
  const errors = b.errors ?? [];
  return (
    <>
      {[...errors, ...(b.warnings ?? [])].map((issue, i) => {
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
          <p
            key={i}
            className={
              i < errors.length
                ? 'tw:text-error-fg tw:wrap-anywhere'
                : 'tw:text-warning-fg tw:wrap-anywhere'
            }
          >
            {message}
          </p>
        );
      })}
      {editable &&
        b.warnings?.map((w) => {
          if (w.sheet !== 'leases' || w.field !== 'roomNo' || !w.rowNumber)
            return null;
          const line = Number(w.rowNumber);
          const roomNo = cell(
            getSheetRows(b.rows, 'leases').find((r) => r.rowNumber === line)
              ?.roomNo,
          );
          if (
            !roomNo ||
            getSheetRows(b.rows, 'rooms').some((r) => cell(r.roomNo) === roomNo)
          )
            return null;
          return (
            <OperatingAction
              inline
              id={id}
              key={'room-' + line}
              title={'补齐房间 ' + roomNo}
              confirm={'在本批次房间清单中补齐 ' + roomNo + '？'}
              run={(_, r) =>
                api.migrationImportsControllerResolveMissingRoom(
                  b.id,
                  line,
                  { action: 'addRoom', updatedAt: b.updatedAt },
                  r,
                )
              }
            />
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
