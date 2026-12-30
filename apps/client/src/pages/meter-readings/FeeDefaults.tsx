import type { FeeOptionDto } from '@rental-hub/api-client';
import { Choice, FormItem, TextInput } from '../../components/ui';

/** 周期为收费建议，临时收费只出一笔。 */
export function FeeDefaults({ item }: { item?: FeeOptionDto }) {
  return (
    <>
      <TextInput
        label="费用名称"
        name="name"
        required
        maxLength={50}
        defaultValue={item?.name}
      />
      <TextInput
        label="默认单价（元）"
        name="price"
        type="number"
        min={0.01}
        step="0.01"
        defaultValue={item?.defaultPrice ?? ''}
      />
      <TextInput
        label="计量单位"
        name="unit"
        required
        maxLength={12}
        defaultValue={item?.unit ?? '次'}
      />
      <FormItem label="收费周期">
        <Choice
          label="收费周期"
          name="cycle"
          defaultValue={item?.cycle ?? 'ONCE'}
          options={[
            { value: 'ONCE', label: '按次' },
            { value: 'MONTHLY', label: '每月' },
          ]}
        />
      </FormItem>
      <TextInput
        type="checkbox"
        label="启用"
        name="enabled"
        defaultChecked={item?.enabled ?? true}
      />
      <small>周期供选择时参考，临时收费只出一笔。</small>
    </>
  );
}
