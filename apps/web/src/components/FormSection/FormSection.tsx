import { useId, type ReactNode } from 'react';
import styles from './FormSection.module.css';

/**
 * 通过 Form.Section 将相关字段组成具名区块，title 指定组名，note 提供整组填写说明。
 * 默认逐行排列。使用 columns={2} 时，将每个字段作为直接子元素，窄屏会自动回到单列。
 * 相邻的分组之间显示分隔线。
 *
 * @example
 * ```tsx
 * <Form.Section title="默认水电单价" note="用于新签租约" columns={2}>
 *   <Form.Item name="defaultWaterUnitPrice" label="水费单价（元/吨）">
 *     <Input className="field-input" inputMode="decimal" />
 *   </Form.Item>
 *   <Form.Item name="defaultPowerUnitPrice" label="电费单价（元/度）">
 *     <Input className="field-input" inputMode="decimal" />
 *   </Form.Item>
 * </Form.Section>
 * ```
 */
export default function FormSection({
  title,
  note,
  columns = 1,
  children,
}: {
  title: string;
  note?: string;
  columns?: 1 | 2;
  children: ReactNode;
}) {
  const heading = useId();
  return (
    <section className={styles.section} aria-labelledby={heading}>
      <h3 id={heading} className="m-0 px-4 text-base text-ink">
        {title}
      </h3>
      {note && <p className="mt-1 mb-0 px-4 text-sm text-muted">{note}</p>}
      <div className={columns === 2 ? 'form-field-pair' : undefined}>
        {children}
      </div>
    </section>
  );
}
