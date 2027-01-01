import { useState } from 'react';
import { Flex, TextInput } from '@rental-hub/ui';
import { MeterFields, type MeterValues } from './MeterFields';
import { reading, usage } from './meterUsage';

/** 普通读数受前后两期限制，换表和回零分别校验新表、旧表的区间。 */
export function MeterInput({
  single,
  prefix,
  meter,
  previous,
  next,
  allow,
  onEdit,
}: {
  single: boolean;
  prefix: string;
  meter: 'water' | 'power';
  previous: number | null;
  next: number | null;
  allow: boolean;
  onEdit?: () => void;
}) {
  const [fields, setFields] = useState<MeterValues>({
    value: '',
    old: '',
    initial: '0',
    kind: '',
  });
  const { value: current, old, initial, kind } = fields;
  function update(patch: Partial<MeterValues>) {
    onEdit?.();
    setFields({
      ...fields,
      ...patch,
      ...(patch.kind == null
        ? {}
        : { initial: '0', old: patch.kind ? old : '' }),
    });
  }
  const minimum = kind ? (reading(initial) ?? 0) : (previous ?? 0);
  const [title, unit] = meter === 'water' ? ['水表', '吨'] : ['电表', '度'];
  const result = usage(
    previous,
    current,
    next,
    kind ? { old, initial } : undefined,
  );
  return (
    <Flex
      direction="column"
      gap="sm"
      className={single ? 'tw:divider-t tw:pt-sm' : 'tw:divider-t tw:pt-md'}
    >
      <strong>
        {title}（{unit}）
      </strong>
      <MeterFields
        mode={single ? 'single' : 'batch'}
        title={title}
        prefix={prefix}
        reading={fields}
        update={update}
        minimum={minimum}
        previous={previous ?? 0}
        maximum={next ?? undefined}
        allow={allow && next == null}
      />
      {kind && (
        <TextInput
          label="变更原因"
          onChange={onEdit}
          name={prefix + 'reason'}
          required
          pattern=".*\S.*"
          maxLength={500}
        />
      )}
      <Flex
        align="center"
        justify="space-between"
        wrap
        gap="sm"
        className="tw:text-caption tw:text-secondary tw:tabular-nums"
      >
        <div className="tw:grid tw:gap-xs">
          <span>
            上期读数{' '}
            <b className="tw:text-label tw:font-medium tw:text-text">
              {previous ?? '—'}
            </b>
          </span>
          {next != null && (
            <span>
              下期读数{' '}
              <b className="tw:text-label tw:font-medium tw:text-text">
                {next}
              </b>
            </span>
          )}
        </div>
        <span aria-live="polite" aria-atomic="true" className="tw:ml-auto">
          本期用量{' '}
          <strong className="tw:ml-xs tw:text-amount tw:font-semibold tw:text-accent">
            {result ?? '—'}
          </strong>
          {result != null && ' ' + unit}
        </span>
      </Flex>
      {previous == null && (
        <small className="tw:text-caption tw:text-warning-fg">
          缺少上期读数，暂无法计算用量
        </small>
      )}
    </Flex>
  );
}
