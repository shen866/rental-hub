import { useState } from 'react';
import { Choice, Flex, Grid, TextInput } from '../../components/ui';

function reading(value: string) {
  const number = Number(value);
  return value !== '' &&
    Number.isFinite(number) &&
    number >= 0 &&
    Number(number.toFixed(2)) === number
    ? number
    : null;
}

/** 上期缺失或任一计量区间不合法时不展示用量。换表前后分段计算。 */
function usage(
  previous: number | null,
  current: string,
  next: number | null,
  change?: { old: string; initial: string },
) {
  const value = reading(current);
  if (previous == null || value == null || (next != null && value > next))
    return null;
  if (!change)
    return value >= previous ? Number((value - previous).toFixed(2)) : null;
  const old = reading(change.old);
  const initial = reading(change.initial);
  if (old == null || old < previous || initial == null || value < initial)
    return null;
  return Number((old - previous + value - initial).toFixed(2));
}

/** 普通读数受前后两期限制，换表和回零分别校验新表、旧表的区间。 */
export function MeterInput({
  compact,
  prefix,
  title,
  previous,
  next,
  allow,
}: {
  compact?: boolean;
  prefix: string;
  title: '水表' | '电表';
  previous: number | null;
  next: number | null;
  allow: boolean;
}) {
  const [current, setCurrent] = useState('');
  const [old, setOld] = useState('');
  const [kind, change] = useState('');
  const [initial, setInitial] = useState('0');
  const minimum = kind ? (reading(initial) ?? 0) : (previous ?? 0);
  const unit = title === '水表' ? '吨' : '度';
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
      className={compact ? 'tw:divider-t tw:pt-sm' : 'tw:divider-t tw:pt-md'}
    >
      <Flex align="center" justify="space-between" gap="sm">
        {compact ? (
          <strong className="tw:text-subtitle tw:font-semibold">
            {title}{' '}
            <span className="tw:text-caption tw:font-normal tw:text-secondary">
              ({unit})
            </span>
          </strong>
        ) : (
          <div className="tw:grid tw:gap-xs">
            <strong className="tw:text-subtitle tw:font-semibold">
              {title}
            </strong>
            <span className="tw:text-caption tw:text-secondary">
              本期读数（{unit}）
            </span>
          </div>
        )}
        {allow && next == null && (
          <Choice
            autoWidth
            label={title + '变更'}
            name={prefix + 'kind'}
            value={kind}
            onChange={(value) => {
              if (!value) setOld('');
              change(value);
              setInitial('0');
            }}
            options={[
              { value: '', label: '正常' },
              { value: 'REPLACEMENT', label: '换表' },
              { value: 'RESET', label: '回零' },
            ]}
          />
        )}
      </Flex>
      <TextInput
        aria-label={title + '读数'}
        placeholder={compact ? '输入本期读数' : '请输入表盘示数'}
        className="tw:tabular-nums tw:text-amount tw:font-semibold tw:placeholder:text-label tw:placeholder:font-normal"
        decimal
        required
        name={prefix}
        onChange={(e) => setCurrent(e.target.value)}
        min={minimum}
        max={next ?? undefined}
      />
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
      {kind && (
        <>
          <Grid columns={2}>
            <TextInput
              decimal
              required
              name={prefix + 'old'}
              onChange={(e) => setOld(e.target.value)}
              min={previous ?? 0}
              label="旧表终值"
            />
            <TextInput
              decimal
              required
              name={prefix + 'new'}
              min={0}
              label="新表底数"
              readOnly={kind === 'RESET'}
              value={initial}
              onChange={(e) => setInitial(e.target.value)}
            />
          </Grid>
          <TextInput
            label="变更原因"
            name={prefix + 'reason'}
            required
            pattern=".*\S.*"
            maxLength={500}
          />
        </>
      )}
    </Flex>
  );
}
