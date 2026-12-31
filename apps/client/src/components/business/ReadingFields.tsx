import { Grid, TextInput } from '@rental-hub/ui';

/** 入住和换房读数允许为零。计划阶段可选填，实际交接须核对底数。 */
export function ReadingFields({
  water,
  power,
  suffix,
  minWater = 0,
  minPower = 0,
  initialWater,
  initialPower,
  required = true,
}: {
  water: string;
  power: string;
  suffix: string;
  minWater?: number;
  minPower?: number;
  initialWater?: number;
  initialPower?: number;
  required?: boolean;
}) {
  return (
    <Grid columns={2} className="tw:items-start">
      <TextInput
        name={water}
        label={'水表' + suffix + '（吨）'}
        decimal
        required={required}
        min={minWater}
        defaultValue={initialWater ?? ''}
        placeholder={minWater ? '≥ ' + minWater : '请输入'}
      />
      <TextInput
        name={power}
        label={'电表' + suffix + '（度）'}
        decimal
        required={required}
        min={minPower}
        defaultValue={initialPower ?? ''}
        placeholder={minPower ? '≥ ' + minPower : '请输入'}
      />
    </Grid>
  );
}
