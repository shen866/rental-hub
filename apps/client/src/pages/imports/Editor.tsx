import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { OperatingAction } from '../../components/business';
import { Button, Choice, FieldStack, TextInput } from '../../components/ui';
import { cell, rowValues, type BatchRow } from './rows';

type Sheet = (typeof api.migrationSheets)[number];
/** 原始行号保持不变，修正按服务端模板白名单提交。 */
export function Editor({
  id,
  b,
  sheet,
  row,
  done,
}: {
  id: string;
  b: api.BatchReviewDto;
  sheet: Sheet;
  row?: BatchRow;
  done: () => void;
}) {
  const values = row ? rowValues(row) : {};
  const [direction, setDirection] = useState(cell(values.direction ?? ''));
  return (
    <FieldStack>
      <h3>
        {sheet.title} · {row ? '第 ' + row.rowNumber + ' 行' : '新增'}
      </h3>
      <OperatingAction
        inline
        invalidate="apartment"
        id={id}
        title="保存并校验"
        done={done}
        run={(f, r) => {
          const set = Object.fromEntries(
            sheet.fields.map((d) => [d.field, f.get(d.field) || null]),
          );
          return row
            ? api.migrationImportsControllerUpdateBatchRow(
                b.id,
                sheet.key,
                row.rowNumber,
                { set },
                r,
              )
            : api.migrationImportsControllerAddBatchRow(
                b.id,
                sheet.key,
                { set },
                r,
              );
        }}
      >
        {sheet.fields.map((d) => {
          const raw = cell(values[d.field] ?? '');
          const opts = api.migrationFieldChoices(d, direction);
          const label = d.label + (d.required ? ' *' : '');
          return opts ? (
            <Choice
              key={d.field + (d.choicesByDirection ? direction : '')}
              name={d.field}
              label={label}
              defaultValue={d.aliases?.[raw] ?? raw}
              onChange={d.field === 'direction' ? setDirection : undefined}
              options={[
                { label: '未填写', value: '' },
                ...opts.map((value) => ({ value, label: value })),
              ]}
            />
          ) : (
            <TextInput
              key={d.field}
              label={label}
              name={d.field}
              defaultValue={raw}
              placeholder={d.note}
            />
          );
        })}
      </OperatingAction>
      {row && (
        <OperatingAction
          inline
          invalidate="apartment"
          id={id}
          title="删除记录"
          confirm={'删除第 ' + row.rowNumber + ' 行？'}
          done={done}
          run={(_, r) =>
            api.migrationImportsControllerDeleteBatchRow(
              b.id,
              sheet.key,
              row.rowNumber,
              r,
            )
          }
        />
      )}
      <Button appearance="soft" onClick={done}>
        取消编辑
      </Button>
    </FieldStack>
  );
}
