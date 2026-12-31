import { Card, Grid, TextInput } from '@rental-hub/ui';

/** 公寓默认价可清空，签约价由调用方要求必填。 */
export function UtilityRates({
  water,
  power,
  waterName = 'water',
  powerName = 'power',
  required = false,
}: {
  water?: number;
  power?: number;
  waterName?: string;
  powerName?: string;
  required?: boolean;
}) {
  return (
    <Card stack>
      <h3>{required ? '合同水电单价' : '默认水电单价（选填）'}</h3>
      <Grid columns={2} className="tw:items-start">
        {[
          { name: waterName, label: '水费（元/吨）', value: water },
          { name: powerName, label: '电费（元/度）', value: power },
        ].map(({ name, label, value }) => (
          <TextInput
            key={name}
            decimal
            name={name}
            label={label}
            min={0.01}
            max={required ? undefined : 99999999.99}
            required={required}
            placeholder={required ? '请输入' : '未设置'}
            defaultValue={value ?? ''}
          />
        ))}
      </Grid>
      <small>
        {required
          ? '按合同约定填写，调整仅对本租约生效。'
          : '仅供后续新签租约自动带入，不影响已有租约。'}
      </small>
    </Card>
  );
}
