import { FieldPair } from '../ui/Layout';
import { DecimalInput } from '../ui/Inputs';

/** 表底和终读数允许为零，字段名与办理表单的提交契约一致。 */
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
    <FieldPair>
      {[water, power].map((name, index) => (
        <label key={name}>
          {index ? '电表' : '水表'}
          {suffix}
          <DecimalInput required min={0} name={name} />
        </label>
      ))}
    </FieldPair>
  );
}
