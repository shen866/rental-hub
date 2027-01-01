import type { MeterTransitionDto } from '@rental-hub/api-client';
import { Choice, FormItem, Grid, TextInput } from '@rental-hub/ui';

export type MeterValues = {
  value: string;
  kind: '' | MeterTransitionDto['kind'];
  old: string;
  initial: string;
};

/** 读数和衔接方式并排展示，按需展开旧表与新表读数。 */
export function MeterFields({
  mode,
  title,
  prefix,
  allow,
  minimum,
  previous,
  maximum,
  reading,
  update,
}: {
  mode?: 'single' | 'batch';
  title: string;
  prefix: string;
  allow: boolean;
  minimum: number;
  previous: number;
  maximum?: number;
  reading: MeterValues;
  update: (patch: Partial<MeterValues>) => void;
}) {
  const { value, kind, old, initial } = reading;
  return (
    <>
      <Grid columns={allow ? 2 : 1} className="tw:items-start">
        <TextInput
          label={title + '本次读数'}
          decimal
          name={prefix}
          required={mode !== 'single' || !!kind}
          min={mode === 'batch' && !kind ? 0 : minimum}
          max={mode === 'batch' ? undefined : maximum}
          value={value}
          onChange={(e) => update({ value: e.target.value })}
        />
        {allow && (
          <FormItem label="读数衔接">
            <Choice
              label={title + '读数衔接'}
              name={prefix + 'kind'}
              value={kind}
              onChange={(v) => update({ kind: v as MeterValues['kind'] })}
              options={[
                { value: '', label: '正常' },
                { value: 'REPLACEMENT', label: '换表' },
                { value: 'RESET', label: '回零' },
              ]}
            />
          </FormItem>
        )}
      </Grid>
      {kind && (
        <Grid columns={2} className="tw:items-start">
          <TextInput
            decimal
            label={kind === 'RESET' ? '回零边界' : '旧表终值'}
            name={prefix + 'old'}
            required
            min={previous}
            value={old}
            onChange={(e) => update({ old: e.target.value })}
          />
          <TextInput
            decimal
            label="新表底数"
            required
            name={prefix + 'new'}
            min={0}
            readOnly={kind === 'RESET'}
            value={kind === 'RESET' ? '0' : initial}
            onChange={(e) => update({ initial: e.target.value })}
          />
        </Grid>
      )}
    </>
  );
}
