import { clsx } from 'clsx';
import { useId, useState } from 'react';
import { Button, Drawer, FieldStack, FormStack } from '../../components/ui';
import { RangeField } from './RangeField';
import {
  availability,
  type Candidate,
  type Criteria,
  initial,
  matchesViewing,
  measures,
} from './viewing';

import { toggle } from '../../components/business';
/** 筛选条件在确认前只保存在当前面板。 */
export function ViewingFilter({
  criteria,
  today,
  items,
  apply,
  close,
}: {
  criteria: Criteria;
  today: string;
  items: Candidate[];
  apply: (v: Criteria) => void;
  close: () => void;
}) {
  const formId = useId();
  const [draft, set] = useState(criteria);
  const invalid = measures.some(
    (k) => draft[k].every(Boolean) && Number(draft[k][0]) > Number(draft[k][1]),
  );
  return (
    <Drawer
      grouped
      className={filterDrawerClasses}
      bodyClassName={filterBodyClasses}
      footerClassName={filterFooterClasses}
      cancelLabel="取消"
      title="带看筛选"
      onClose={close}
      footer={
        <>
          <Button appearance="soft" onClick={() => set(initial)}>
            重置
          </Button>
          <Button type="submit" form={formId} disabled={invalid}>
            {invalid
              ? '请检查范围'
              : '查看 ' +
                items.filter((r) => matchesViewing(r, draft, today)).length +
                ' 间房'}
          </Button>
        </>
      }
    >
      <FormStack
        id={formId}
        className=""
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (invalid) return;
          apply(draft);
          close();
        }}
      >
        <div className="tw:grid tw:gap-lg">
          <FieldStack variant="plain" className="tw:min-w-0">
            <legend className="tw:p-0 tw:mb-sm tw:font-semibold tw:text-body-size">
              房间状态
            </legend>
            <div className="tw:flex tw:gap-sm">
              {availability.map((v) => (
                <Button
                  className={choiceClasses}
                  appearance="plain"
                  type="button"
                  key={v}
                  aria-pressed={draft.status === v}
                  onClick={() => set({ ...draft, status: v })}
                >
                  {v}
                </Button>
              ))}
            </div>
            <small className="tw:block tw:mt-sm tw:font-normal tw:text-micro">
              即将退租含已预约退房或 7 天内到期的在租房间
            </small>
          </FieldStack>
          {(['rent', 'floor', 'layout', 'area', 'direction'] as const).map(
            (key) => {
              if (key === 'rent' || key === 'area') {
                const label = key === 'rent' ? '月租（元）' : '面积（㎡）';
                return (
                  <RangeField
                    key={key}
                    label={label}
                    value={draft[key]}
                    onChange={(pair) => set({ ...draft, [key]: pair })}
                  />
                );
              }
              const options = Array.from(
                new Set(
                  items.map((r) => r[key]).filter((v): v is string => !!v),
                ),
              );
              if (key === 'floor') options.sort((a, b) => +a - +b);
              if (!options.length) return null;
              return (
                <FieldStack variant="plain" className="tw:min-w-0" key={key}>
                  <legend className="tw:p-0 tw:mb-sm tw:font-semibold tw:text-body-size">
                    {
                      { floor: '意向楼层', direction: '朝向', layout: '户型' }[
                        key
                      ]
                    }
                    <small className="tw:font-normal tw:ml-sm tw:text-micro">
                      可多选
                    </small>
                  </legend>
                  <div className="tw:flex tw:flex-wrap tw:gap-sm">
                    {['', ...options].map((v) => (
                      <Button
                        className={choiceClasses}
                        appearance="plain"
                        type="button"
                        key={v}
                        aria-pressed={
                          v ? draft[key].includes(v) : !draft[key].length
                        }
                        onClick={() =>
                          set({
                            ...draft,
                            [key]: v ? toggle(draft[key], v) : [],
                          })
                        }
                      >
                        {v ? (key === 'floor' ? v + ' 层' : v) : '不限'}
                      </Button>
                    ))}
                  </div>
                </FieldStack>
              );
            },
          )}
        </div>
      </FormStack>
    </Drawer>
  );
}

const filterDrawerClasses = 'tw:[--drawer-max-height:92dvh]';
const filterBodyClasses = 'tw:grid tw:gap-lg tw:py-lg tw:px-(--panel-x)';
const filterFooterClasses = clsx(
  'tw:flex-none tw:grid tw:items-center tw:gap-2.5 tw:grid-cols-[1fr_2fr]',
  'tw:bg-surface tw:divider-t tw:[padding:--spacing(2.5)_var(--panel-x)_var(--bar-bottom)]',
);

const choiceClasses = clsx(
  'tw:aria-[pressed=false]:font-normal tw:aria-[pressed=false]:text-text',
  'tw:text-label tw:wrap-anywhere',
  'tw:bg-surface tw:border tw:border-solid tw:border-divider tw:rounded-control',
  'tw:min-h-10 tw:min-w-12.5 tw:py-1.25 tw:px-3.25',
  'tw:hover:bg-selected',
  'tw:aria-pressed:text-accent tw:aria-pressed:border-accent tw:aria-pressed:bg-selected',
  'tw:aria-pressed:font-semibold',
);
