import { clsx } from 'clsx';
import { type ReactNode, useId, useState } from 'react';
import { Button, Drawer, FormStack } from '@rental-hub/ui';
import { RangeField } from './RangeField';
import {
  type Attributes,
  type Criteria,
  initial,
  matchesAttributes,
  measures,
} from './viewing';

import { FilterOptions } from './FilterOptions';
/** 筛选条件在确认前只保存在当前面板。 */
export function ViewingFilter({
  criteria,
  children,
  reset,
  candidates,
  pending,
  items,
  apply,
  close,
}: {
  criteria: Criteria;
  children?: ReactNode;
  reset?: () => void;
  candidates?: Attributes[];
  pending?: boolean;
  items: Attributes[];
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
      bodyClassName={filterBodyClasses}
      footerClassName={filterFooterClasses}
      cancelLabel="取消"
      title="房间筛选"
      onClose={close}
      footer={
        <>
          <Button
            appearance="soft"
            onClick={() => {
              set(initial);
              reset?.();
            }}
          >
            重置
          </Button>
          <Button type="submit" form={formId} disabled={invalid || pending}>
            {pending
              ? '正在加载…'
              : invalid
                ? '请检查范围'
                : '查看 ' +
                  (candidates ?? items).filter((r) =>
                    matchesAttributes(r, draft),
                  ).length +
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
          if (invalid || pending) return;
          apply(draft);
          close();
        }}
      >
        <div className="tw:grid tw:gap-lg">
          {children}
          {(['rent', 'layout', 'area', 'direction'] as const).map((key) => {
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
              new Set(items.map((r) => r[key]).filter((v): v is string => !!v)),
            );

            if (!options.length) return null;
            return (
              <FilterOptions
                key={key}
                title={key === 'direction' ? '朝向' : '户型'}
                options={options}
                values={draft[key]}
                change={(values) => set({ ...draft, [key]: values })}
              />
            );
          })}
        </div>
      </FormStack>
    </Drawer>
  );
}

const filterBodyClasses = 'tw:grid tw:gap-lg tw:py-lg tw:px-(--panel-x)';
const filterFooterClasses = clsx(
  'tw:flex-none tw:grid tw:items-center tw:gap-2.5 tw:grid-cols-[1fr_2fr]',
  'tw:bg-surface tw:divider-t tw:[padding:--spacing(2.5)_var(--panel-x)_var(--bar-bottom)]',
);
