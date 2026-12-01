import SheetFormLayout from '../../components/SheetFormLayout';
import {
  AddOutline,
  CheckOutline,
  CloseOutline,
  DeleteOutline,
  EditSOutline,
} from 'antd-mobile-icons';
import ActionButton from '../../components/ActionButton';
import FieldTrigger from '../../components/FieldTrigger';
import { Popup } from 'antd-mobile';
import { useState } from 'react';
import type { EscalationStepDto } from '@rental-hub/api-client';
import IconActionButton from '../../components/IconActionButton';
import { Input, Selector } from '../../components/FieldControls';
import { formatMoney } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import styles from './MasterLeaseEscalationFields.module.css';

const escalationTypes = [
  { label: '按比例', value: 'RATE' },
  { label: '按金额', value: 'AMOUNT' },
] satisfies { label: string; value: EscalationStepDto['type'] }[];

type Draft = {
  index: number;
  cycle: string;
  type: EscalationStepDto['type'];
  amount: string;
};

const percent = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 10 });

/** 在独立抽屉中暂存递增档位，每次编辑一档，保存后回填合同。 */
export default function MasterLeaseEscalationFields({
  value,
  onChange,
}: {
  value: EscalationStepDto[];
  onChange: (steps: EscalationStepDto[]) => void;
}) {
  const [steps, setSteps] = useState<EscalationStepDto[]>();
  const [draft, setDraft] = useState<Draft>();
  const close = () => {
    setSteps(undefined);
    setDraft(undefined);
  };
  const cycle = Number(draft?.cycle);
  const amount = Number(draft?.amount);
  const valid =
    Number.isSafeInteger(cycle) &&
    cycle >= 1 &&
    Boolean(draft?.amount.trim()) &&
    Number.isFinite(amount) &&
    amount >= 0;

  /** 确认单档编辑后保留其他档位，合同表单仅接收已完成的配置。 */
  const saveStep = () => {
    if (!steps || !draft || !valid) return;
    const next = steps.slice();
    next[draft.index] = {
      startCycle: cycle,
      type: draft.type,
      value: draft.type === 'RATE' ? amount / 100 : amount,
    };
    setSteps(next);
    setDraft(undefined);
  };

  return (
    <>
      <FieldTrigger
        onClick={() => setSteps(value)}
        aria-expanded={Boolean(steps)}
      >
        租金递增 · {value.length ? `已配置 ${value.length} 档` : '选填'}
      </FieldTrigger>
      {steps && (
        <Popup
          visible
          onClose={close}
          onMaskClick={close}
          bodyClassName={popupStyles.bottomSheetBody}
        >
          <SheetFormLayout
            title="租金递增"
            onClose={close}
            action={
              draft ? (
                <ActionButton
                  size="small"
                  icon={<CheckOutline />}
                  color="primary"
                  disabled={!valid}
                  onClick={saveStep}
                >
                  确认档位
                </ActionButton>
              ) : (
                <ActionButton
                  size="small"
                  icon={<CheckOutline />}
                  color="primary"
                  onClick={() => {
                    onChange(steps);
                    close();
                  }}
                >
                  完成配置
                </ActionButton>
              )
            }
          >
            {draft ? (
              <div className={styles.editor}>
                <Selector
                  columns={2}
                  value={[draft.type]}
                  options={escalationTypes}
                  onChange={([type]) => {
                    if (type) setDraft({ ...draft, type });
                  }}
                />
                <div className={styles.inputs}>
                  <label className={layoutStyles.dateFilterField}>
                    <span className={layoutStyles.formFieldLabel}>
                      起始期数
                    </span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={draft.cycle}
                      onChange={(cycle) => setDraft({ ...draft, cycle })}
                    />
                  </label>
                  <label className={layoutStyles.dateFilterField}>
                    <span className={layoutStyles.formFieldLabel}>
                      {draft.type === 'RATE'
                        ? '递增比例（%）'
                        : '递增金额（元）'}
                    </span>
                    <Input
                      inputMode="decimal"
                      type="number"
                      min={0}
                      step="any"
                      value={draft.amount}
                      onChange={(amount) => setDraft({ ...draft, amount })}
                    />
                  </label>
                </div>
                <div className={layoutStyles.inlineActions}>
                  <ActionButton
                    icon={<CloseOutline />}
                    size="small"
                    fill="none"
                    onClick={() => setDraft(undefined)}
                  >
                    取消
                  </ActionButton>
                </div>
              </div>
            ) : (
              <>
                <p className={popupStyles.popupSubtitle}>
                  从指定计费周期开始递增。
                </p>
                {steps.map((step, index) => (
                  <div className={styles.step} key={index}>
                    <span>第 {step.startCycle} 期起</span>
                    <strong>
                      {step.type === 'RATE'
                        ? `+${percent.format(step.value * 100)}%`
                        : `+${formatMoney(step.value)}`}
                    </strong>
                    <IconActionButton
                      label={`编辑第 ${step.startCycle} 期档位`}
                      icon={<EditSOutline />}
                      onClick={() =>
                        setDraft({
                          index,
                          cycle: String(step.startCycle),
                          type: step.type,
                          amount:
                            step.type === 'RATE'
                              ? percent
                                  .format(step.value * 100)
                                  .replaceAll(',', '')
                              : String(step.value),
                        })
                      }
                    />
                    <IconActionButton
                      label={`移除第 ${step.startCycle} 期档位`}
                      icon={<DeleteOutline />}
                      color="danger"
                      onClick={() =>
                        setSteps(
                          steps.filter((_, stepIndex) => stepIndex !== index),
                        )
                      }
                    />
                  </div>
                ))}
                <div className={styles.actions}>
                  <ActionButton
                    icon={<AddOutline />}
                    fill="outline"
                    onClick={() =>
                      setDraft({
                        index: steps.length,
                        cycle: String(
                          Math.max(
                            2,
                            ...steps.map((step) => step.startCycle + 1),
                          ),
                        ),
                        type: 'RATE',
                        amount: '',
                      })
                    }
                  >
                    添加档位
                  </ActionButton>
                </div>
              </>
            )}
          </SheetFormLayout>
        </Popup>
      )}
    </>
  );
}
