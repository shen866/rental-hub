import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { Notice, OperatingAction } from '../../components/business';
import { Choice, Disclosure } from '../../components/ui';

/** 改用途时使用对应的识别建议，重建解析行需再次确认。 */
export function Mapping({
  id,
  batch,
  workbook,
  done,
}: {
  id: string;
  batch: api.BatchReviewDto;
  workbook: api.WorkbookReviewDto;
  done: () => void;
}) {
  const [sheets, set] = useState(workbook.mapping);
  return (
    <OperatingAction
      invalidate="apartment"
      id={id}
      title="保存字段匹配"
      confirm="将从原文件重新解析，覆盖当前批次的手工修正。"
      done={done}
      run={(_, r) =>
        api.migrationImportsControllerSaveMapping(
          batch.id,
          { sheets, digest: workbook.digest, updatedAt: batch.updatedAt },
          r,
        )
      }
    >
      {sheets.map((s, i) => {
        const source = workbook.sheets.find((item) => item.name === s.name);
        if (!source)
          return <Notice key={s.name} message="源表已变更，请返回刷新批次" />;
        const fields = api.migrationSheets.find(
          (d) => d.key === s.target,
        )?.fields;
        const update = (target: string, values: string[]) =>
          set(
            sheets.map((v, k) =>
              k === i ? { ...s, target, fields: values } : v,
            ),
          );
        return (
          <Disclosure
            card
            summary={
              s.name +
              ' · ' +
              (api.migrationSheets.find((d) => d.key === s.target)?.title ??
                '跳过')
            }
            key={s.name}
          >
            <Choice
              label="对应工作表"
              value={s.target}
              onChange={(t) =>
                update(
                  t,
                  source.suggestions.find((v) => v.target === t)?.fields ??
                    source.headers.map(() => ''),
                )
              }
              options={[
                { label: '跳过', value: '' },
                ...api.migrationSheets.map((d) => ({
                  value: d.key,
                  label: d.title,
                })),
              ]}
            />
            {fields &&
              source.headers.map((h, j) => (
                <Choice
                  key={j}
                  label={h + ' · ' + (source.samples[j] ?? '')}
                  value={s.fields[j] ?? ''}
                  options={[
                    { label: '忽略', value: '' },
                    ...fields.map((d) => ({
                      value: d.field,
                      label: d.label + (d.required ? ' *' : ''),
                    })),
                  ]}
                  onChange={(v) =>
                    update(
                      s.target,
                      source.headers.map((_, k) =>
                        k === j ? v : (s.fields[k] ?? ''),
                      ),
                    )
                  }
                />
              ))}
          </Disclosure>
        );
      })}
    </OperatingAction>
  );
}
