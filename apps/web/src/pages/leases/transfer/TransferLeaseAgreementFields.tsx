import { Form, Input, Switch } from 'antd-mobile';
import dayjs from 'dayjs';
import { LeaseDetailResponseDtoRentCycle } from '@rental-hub/api-client';
import DateField from '../../../components/DateField';
import PickerField from '../../../components/PickerField/PickerField';
import { rentCycleLabels } from '../../../lib/labels';
import { amountRule } from '../../../lib/amount-rule';
import LeaseFeeFields from '../LeaseFeeFields';
import { validateLeaseFees } from '../lease-fees';
import LeaseTermOptions from '../LeaseTermOptions';

/** 同页录入新约条款和入住表底，一次校验后进入换房结算。 */
export default function TransferLeaseAgreementFields({
  tenantName,
  newStartDate,
  endDate,
  onEndDateChange,
}: {
  tenantName: string;
  newStartDate: string;
  endDate?: string;
  onEndDateChange: (endDate: string) => void;
}) {
  return (
    <div className="@container [--padding-left:0px] [--padding-right:0px] [--border-inner:none] px-4">
      <section
        className="pbs-4 pbe-2 [&+&]:[border-top:1px_solid_var(--line)] [&_h3]:m-0"
        aria-labelledby="transfer-term-heading"
      >
        <h3 id="transfer-term-heading">租客与租期</h3>
        <div
          className="grid grid-cols-2 gap-y-0 gap-x-4 [align-items:start] [&>*]:min-w-0 [&>*]:[overflow-wrap:anywhere]
          [@container(max-width:17rem)]:grid-cols-1"
        >
          <Form.Item label="租客">{tenantName}</Form.Item>
          <Form.Item
            name="autoRenew"
            label="到期自动续租"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
          <Form.Item label="起租日期">{newStartDate}</Form.Item>
          <Form.Item
            name="newEndDate"
            label="新租约结束日"
            rules={[
              { required: true },
              {
                validator: (_, value: string) =>
                  !value || value > newStartDate
                    ? Promise.resolve()
                    : Promise.reject(new Error('结束日须晚于新房起租日')),
              },
            ]}
          >
            <DateField
              minDate={dayjs(newStartDate).add(1, 'day').format('YYYY-MM-DD')}
            />
          </Form.Item>
        </div>
        <LeaseTermOptions
          startDate={newStartDate}
          endDate={endDate}
          onSelect={onEndDateChange}
        />
      </section>
      <section
        className="pbs-4 pbe-2 [&+&]:[border-top:1px_solid_var(--line)] [&_h3]:m-0"
        aria-labelledby="transfer-fees-heading"
      >
        <h3 id="transfer-fees-heading">租金与押金</h3>
        <div
          className="grid grid-cols-2 gap-y-0 gap-x-4 [align-items:start] [&>*]:min-w-0 [&>*]:[overflow-wrap:anywhere]
          [@container(max-width:17rem)]:grid-cols-1"
        >
          <Form.Item
            name="rentAmount"
            label="新租约每期租金（元）"
            rules={[
              { required: true, message: '请输入新租约租金' },
              amountRule(),
            ]}
          >
            <Input
              className="field-input"

              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item
            name="roomDepositAmount"
            label="新房押金（元）"
            rules={[
              { required: true, message: '请填写新房押金' },
              amountRule(),
            ]}
          >
            <Input className="field-input" inputMode="decimal" />
          </Form.Item>
          <Form.Item
            name="rentCycle"
            label="付款周期"
            rules={[{ required: true }]}
          >
            <PickerField
              title="付款周期"
              options={Object.values(LeaseDetailResponseDtoRentCycle).map(
                (value) => ({ value, label: rentCycleLabels[value] }),
              )}
            />
          </Form.Item>
          <Form.Item
            name="paymentDay"
            label="每月交租日"
            rules={[
              { required: true },
              {
                pattern: /^([1-9]|[12][0-9]|3[01])$/,
                message: '请输入 1 至 31 的整数',
              },
            ]}
          >
            <Input className="field-input" inputMode="numeric" />
          </Form.Item>
          {(
            [
              ['waterUnitPrice', '水费单价', '元/吨'],
              ['powerUnitPrice', '电费单价', '元/度'],
            ] as const
          ).map(([name, label, unit]) => (
            <Form.Item
              key={name}
              name={name}
              label={`${label}（${unit}）`}
              rules={[{ required: true }, amountRule(0.01)]}
            >
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
          ))}
        </div>
        <Form.Item
          name="fees"
          label="合同内附加费"
          rules={[{ validator: validateLeaseFees }]}
        >
          <LeaseFeeFields />
        </Form.Item>
      </section>
      <section
        className="pbs-4 pbe-2 [&+&]:[border-top:1px_solid_var(--line)] [&_h3]:m-0"
        aria-labelledby="transfer-reading-heading"
      >
        <h3 id="transfer-reading-heading">入住表底</h3>
        <div
          className="grid grid-cols-2 gap-y-0 gap-x-4 [align-items:start] [&>*]:min-w-0 [&>*]:[overflow-wrap:anywhere]
          [@container(max-width:17rem)]:grid-cols-1"
        >
          {(
            [
              ['initialWaterReading', '新房水表起始读数', '吨'],
              ['initialPowerReading', '新房电表起始读数', '度'],
            ] as const
          ).map(([name, label, unit]) => (
            <Form.Item
              key={name}
              name={name}
              label={`${label}（${unit}）`}
              rules={[
                { required: true, message: `请填写${label}` },
                {
                  pattern: /^\d+(\.\d{1,2})?$/,
                  message: '请输入非负读数，最多两位小数',
                },
              ]}
            >
              <Input
                className="field-input"
                type="number"
                inputMode="decimal"
                min={0}
                step={0.01}
              />
            </Form.Item>
          ))}
        </div>
      </section>
    </div>
  );
}
