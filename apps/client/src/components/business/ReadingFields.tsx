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
}: {
  water: string;
  power: string;
  suffix: string;
}) {
  return (
    <Grid columns={2}>
      {Object.entries({ 水表: water, 电表: power }).map(([label, name]) => (
        <label
          key={name}
          className="tw:grid tw:gap-1.5 tw:font-semibold tw:min-w-0 tw:text-secondary tw:text-caption tw:[&_input]:text-text"
        >
          {label}
          {suffix}
          <TextInput decimal required min={0} name={name} />
        </label>
      ))}
    </Grid>
  );
}
