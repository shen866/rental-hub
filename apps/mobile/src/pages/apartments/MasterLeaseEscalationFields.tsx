import { Button } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import type { EscalationStepDto } from '@rental-hub/api-client';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';

const escalationTypes = [
  { label: '比例递增', value: 'RATE' },
  { label: '金额递增', value: 'AMOUNT' },
];

/** 编辑拿房合同各租金递增周期。比例按百分数输入，提交时转换为后端小数。 */
export default function MasterLeaseEscalationFields({
  value,
  onChange,
}: {
  value: EscalationStepDto[];
  onChange: (steps: EscalationStepDto[]) => void;
}) {
  const update = (index: number, patch: Partial<EscalationStepDto>) => {
    onChange(
      value.map((step, stepIndex) =>
        stepIndex === index ? { ...step, ...patch } : step,
      ),
    );
  };

  return (
    <div className={popupStyles.popupSection}>
      <p>租金递增档位</p>
      <p className={recordStyles.recordRowDescription}>
        到达起始周期时生效。比例输入百分数，例如 5 表示 5%。
      </p>
      {value.map((step, index) => (
        <div
          className={recordStyles.recordRow}
          key={`${index}-${step.startCycle}`}
        >
          <div className={layoutStyles.dateFilterField}>
            <span className={layoutStyles.formFieldLabel}>第几期起</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              value={String(step.startCycle)}
              onChange={(input) => update(index, { startCycle: Number(input) })}
            />
          </div>
          <Selector
            columns={2}
            value={[step.type]}
            options={escalationTypes}
            onChange={(selected) => {
              const type = selected[0] as EscalationStepDto['type'] | undefined;
              if (type) update(index, { type });
            }}
          />
          <div className={layoutStyles.dateFilterField}>
            <span className={layoutStyles.formFieldLabel}>
              {step.type === 'RATE' ? '递增百分比（%）' : '递增金额（元）'}
            </span>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.01}
              value={String(
                step.type === 'RATE' ? step.value * 100 : step.value,
              )}
              onChange={(input) => {
                const amount = Number(input);
                update(index, {
                  value: step.type === 'RATE' ? amount / 100 : amount,
                });
              }}
            />
          </div>
          <Button
            size="small"
            color="danger"
            fill="none"
            onClick={() =>
              onChange(value.filter((_, stepIndex) => stepIndex !== index))
            }
          >
            移除
          </Button>
        </div>
      ))}
      <Button
        size="small"
        fill="outline"
        onClick={() =>
          onChange([
            ...value,
            {
              startCycle: Math.max(
                2,
                ...value.map((step) => step.startCycle + 1),
              ),
              type: 'RATE',
              value: 0,
            },
          ])
        }
      >
        添加递增档位
      </Button>
    </div>
  );
}
