import {
  DownOutline,
  AddOutline,
  CheckOutline,
  CloseOutline,
  DeleteOutline,
  EditSOutline,
} from 'antd-mobile-icons';
import { Input, Selector, Button, Popup } from 'antd-mobile';
import { useState } from 'react';
import type { EscalationStepDto } from '@rental-hub/api-client';
import usePopupVisible from '../../../../../hooks/usePopupVisible';
import usePopupTarget from '../../../../../hooks/usePopupTarget';
import SheetFormLayout from '../../../../../components/SheetFormLayout/SheetFormLayout';
import { formatMoney } from '../../../../../lib/format';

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
  const [displayedSteps, stepsTransition] = usePopupTarget(steps);
  const popupVisible = usePopupVisible(stepsTransition.visible);
  const close = () => {
    setSteps(undefined);
  };
  const cycle = Number(draft?.cycle);
  const amount = Number(draft?.amount);
  const validAmount =
    !!draft && /^\d+(?:\.\d+)?$/.test(draft.amount) && Number.isFinite(amount);
  const valid = Number.isSafeInteger(cycle) && cycle >= 1 && validAmount;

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
      <button
        type="button"
        className="field-trigger"
        onClick={() => {
          setDraft(undefined);
          setSteps(value);
        }}
        aria-expanded={Boolean(steps)}
        aria-haspopup="dialog"
      >
        <span className="overflow-hidden whitespace-nowrap text-ellipsis">
          租金递增{value.length > 0 && ` · 已配置 ${value.length} 档`}
        </span>
        <DownOutline aria-hidden="true" />
      </button>
      {displayedSteps && (
        <Popup
          visible={popupVisible}
          afterClose={stepsTransition.afterClose}
          onClose={close}
          onMaskClick={close}
          bodyClassName="bottom-sheet"
        >
          <SheetFormLayout
            title="租金递增"
            onClose={close}
            action={
              draft ? (
                <Button
                  size="small"
                  color="primary"
                  disabled={!valid}
                  onClick={saveStep}
                >
                  <CheckOutline aria-hidden="true" />
                  确认档位
                </Button>
              ) : (
                <Button
                  size="small"
                  color="primary"
                  onClick={() => {
                    onChange(displayedSteps);
                    close();
                  }}
                >
                  <CheckOutline aria-hidden="true" />
                  完成配置
                </Button>
              )
            }
          >
            {draft ? (
              <div className="grid gap-3">
                <Selector
                  className="field-selector"
                  columns={2}
                  value={[draft.type]}
                  options={escalationTypes}
                  onChange={([type]) => {
                    if (type) setDraft({ ...draft, type });
                  }}
                />
                <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
                  <label className="flex flex-1 flex-col gap-1 min-w-0">
                    <span className="text-muted text-ui-meta">起始期数</span>
                    <Input
                      className="field-input"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={draft.cycle}
                      onChange={(cycle) => setDraft({ ...draft, cycle })}
                    />
                  </label>
                  <label className="flex flex-1 flex-col gap-1 min-w-0">
                    <span className="text-muted text-ui-meta">
                      {draft.type === 'RATE'
                        ? '递增比例（%）'
                        : '递增金额（元）'}
                    </span>
                    <Input
                      className="field-input"
                      inputMode="decimal"
                      value={draft.amount}
                      onChange={(amount) => setDraft({ ...draft, amount })}
                    />
                    {draft.amount && !validAmount && (
                      <span role="alert">请输入非负数值，如 10 或 10.5</span>
                    )}
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="small"
                    fill="none"
                    onClick={() => setDraft(undefined)}
                  >
                    <CloseOutline aria-hidden="true" />
                    取消
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-muted text-ui-secondary leading-ui-body [margin:-4px_0_var(--space-16)]">
                  从指定计费周期开始递增。
                </p>
                {displayedSteps.map((step, index) => (
                  <div
                    className="grid grid-cols-[minmax(0,1fr)_minmax(0,max-content)_auto_auto] items-center gap-1 min-h-11
                      [border-bottom:1px_solid_var(--line)] [overflow-wrap:anywhere]"
                    key={index}
                  >
                    <span>第 {step.startCycle} 期起</span>
                    <strong>
                      {step.type === 'RATE'
                        ? `+${percent.format(step.value * 100)}%`
                        : `+${formatMoney(step.value)}`}
                    </strong>
                    <Button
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
                      aria-label={`编辑第 ${step.startCycle} 期档位`}
                      size="small"
                      fill="none"
                      color="primary"
                    >
                      <EditSOutline />
                    </Button>
                    <Button
                      color="danger"
                      onClick={() =>
                        setSteps(
                          displayedSteps.filter(
                            (_, stepIndex) => stepIndex !== index,
                          ),
                        )
                      }
                      aria-label={`移除第 ${step.startCycle} 期档位`}
                      size="small"
                      fill="none"
                    >
                      <DeleteOutline />
                    </Button>
                  </div>
                ))}
                <div className="grid grid-cols-[1fr_1fr] gap-2 mt-3">
                  <Button
                    size="small"
                    fill="outline"
                    onClick={() =>
                      setDraft({
                        index: displayedSteps.length,
                        cycle: String(
                          Math.max(
                            2,
                            ...displayedSteps.map(
                              (step) => step.startCycle + 1,
                            ),
                          ),
                        ),
                        type: 'RATE',
                        amount: '',
                      })
                    }
                  >
                    <AddOutline aria-hidden="true" />
                    添加档位
                  </Button>
                </div>
              </>
            )}
          </SheetFormLayout>
        </Popup>
      )}
    </>
  );
}
