import {
  utilityMeterControllerRecord,
  type UtilityMeterDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { OperatingAction } from '../../components/business';
import {
  useConfirmation,
  Card,
  Flex,
  DateField,
  TextInput,
} from '../../components/ui';
import { money } from '../../lib/money';
import { today } from '../../lib/operations';
import { MeterFields } from '../meter-readings/MeterFields';
import { draft, dial, estimateDials, type Draft } from './utilityReadings';

/** 两块表独立衔接，同一张表单保存本期单价与用量。 */
export function UtilityForm({
  id,
  contract,
  data,
  correct,
  done,
}: {
  id: string;
  contract: string;
  data: UtilityMeterDto;
  correct: boolean;
  done: (day: string) => void;
}) {
  const { can, label: apartment } = useScope();
  const ask = useConfirmation();
  const last = data.records.find((r) => !r.replaced);
  const [day, setDay] = useState(correct && last ? last.day : today());
  const [values, set] = useState({
    water: draft(last?.water, correct),
    power: draft(last?.power, correct),
  });
  const [reason, explain] = useState('');
  const initial = !data.base;
  const change = correct || !!values.water.kind || !!values.power.kind;
  const { rows, estimate, ready } = estimateDials(
    values,
    data.base,
    last,
    correct,
    reason,
  );
  const wrongMonth =
    !!last &&
    (correct
      ? day.slice(0, 7) !== last.day.slice(0, 7)
      : day.slice(0, 7) <= last.day.slice(0, 7));
  async function saveReadings(_: FormData, r: RequestInit) {
    if (wrongMonth || rows.some((row) => row.invalid))
      throw Error('请核对日期和表盘读数');
    if (
      !(await ask(
        apartment(id) +
          ' · ' +
          day +
          ' · 水表 ' +
          values.water.value +
          ' 吨 · 电表 ' +
          values.power.value +
          ' 度' +
          (initial ? '' : ' · 预计费用 ' + money(estimate)) +
          (correct ? '。保留原有应付和付款。' : ''),
        {
          title: initial ? '核对起始读数' : '核对本期读数',
          action: '确认保存',
        },
      ))
    )
      return false;
    return utilityMeterControllerRecord(
      contract,
      {
        day,
        previousId: last?.id,
        reason,
        water: dial(values.water, reason, initial),
        power: dial(values.power, reason, initial),
      },
      r,
    );
  }
  return (
    <OperatingAction
      id={id}
      title={initial ? '保存起始读数' : correct ? '保存更正' : '保存总表读数'}
      done={() => done(day)}
      run={saveReadings}
    >
      <DateField
        showLabel
        label="抄表日期"
        name="day"
        required
        value={day}
        onChange={setDay}
      />
      {wrongMonth && (
        <p role="alert">
          {correct ? '只能更正原月份' : '请选择上期之后的月份，同月请更正读数'}
        </p>
      )}
      {rows.map(({ key, d, start, usage, cost, invalid }) => {
        const label = key === 'water' ? '水表' : '电表';
        const unit = key === 'water' ? '吨' : '度';
        const update = (patch: Partial<Draft>) =>
          set({ ...values, [key]: { ...d, ...patch } });
        return (
          <Card stack key={key}>
            <Flex align="center" justify="space-between">
              <strong>{label}</strong>
              {!initial && (
                <small>
                  上期 {start} {unit}
                </small>
              )}
            </Flex>
            {initial ? (
              <TextInput
                decimal
                required
                min={0}
                label={label + '起始数'}
                value={d.value}
                onChange={(e) => update({ value: e.target.value })}
              />
            ) : (
              <>
                <MeterFields
                  title={label}
                  prefix={key}
                  reading={d}
                  update={update}
                  previous={start}
                  minimum={0}
                  allow={can(id, 'meter:transition_confirm')}
                />
                <TextInput
                  decimal
                  required
                  min={0}
                  step="0.0001"
                  label={'单价（元/' + unit + '）'}
                  value={d.price}
                  onChange={(e) => update({ price: e.target.value })}
                />
              </>
            )}
            {invalid ? (
              <p role="alert">读数倒退，请核对换表或回零信息</p>
            ) : (
              !initial && (
                <Flex justify="space-between" wrap gap="sm" aria-live="polite">
                  <small>
                    {d.value
                      ? '用量 ' + Number(usage.toFixed(2)) + ' ' + unit
                      : '待核对用量'}
                  </small>
                  <strong>{d.value && d.price ? money(cost) : '—'}</strong>
                </Flex>
              )
            )}
          </Card>
        );
      })}
      {change && (
        <TextInput
          label="更正或换表、回零原因"
          required
          pattern=".*\S.*"
          maxLength={500}
          value={reason}
          onChange={(e) => explain(e.target.value)}
        />
      )}
      {!initial && (
        <Card stack>
          <strong>本期估算 {ready ? money(estimate) : '—'}</strong>
          <small>按房东账单另行确认应付。已有应付和付款保持不变。</small>
        </Card>
      )}
    </OperatingAction>
  );
}
