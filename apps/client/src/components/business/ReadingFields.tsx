import { clsx } from 'clsx';
import { TextInput } from '../ui/TextInput';
import { Grid } from '../ui/Grid';

/**
 * 水电读数。入住交底或退房抄表。
 * water 和 power 是表单字段名，suffix 补充底数或终读数，允许输入零。退房交接时配合验房和钥匙归还表单使用。
 * 表底和终读数允许为零，字段名与办理表单的提交契约一致。
 *
 * @example
 * ```tsx
 * <ReadingFields water="water" power="power" suffix="底数" />
 * ```
 */
export function ReadingFields({
  water,
  power,
  suffix,
  minWater = 0,
  minPower = 0,
}: {
  water: string;
  power: string;
  suffix: string;
  minWater?: number;
  minPower?: number;
}) {
  return (
    <Grid columns={2}>
      {Object.entries({ 水表: water, 电表: power }).map(([label, name]) => (
        <label
          key={name}
          className={clsx(
            'tw:grid tw:gap-1.5',
            'tw:font-semibold tw:text-secondary tw:text-caption',
            'tw:min-w-0',
          )}
        >
          {label}
          {suffix}
          <TextInput
            className="tw:text-text"
            decimal
            required
            min={name === water ? minWater : minPower}
            name={name}
          />
        </label>
      ))}
    </Grid>
  );
}
