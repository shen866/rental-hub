import DateField from '../../../components/DateField';
import dayjs from 'dayjs';
import { Input, Switch } from 'antd-mobile';
import Form from '../../../components/Form';
import { amountRule } from '../../../lib/amount-rule';
import LeaseFeeFields from '../LeaseFeeFields';
import { validateLeaseFees } from '../lease-fees';

import styles from './LeaseTransfer.module.css';

/** 同页录入新约条款和入住表底，一次校验后进入换房结算。 */
export default function TransferLeaseAgreementFields({
  tenantName,
  openEnded,
  newStartDate,
}: {
  tenantName: string;
  openEnded: boolean;
  newStartDate: string;
}) {
  return (
    <div className={styles.fields}>
      <Form.Section title="租客与租期">
        <div className={styles.pair}>
          <Form.Item label="租客">{tenantName}</Form.Item>
          <Form.Item label="起租日期">{newStartDate}</Form.Item>
          <Form.Item
            name="openEnded"
            label="不定期租赁"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
          {!openEnded && (
            <>
              <Form.Item
                name="endDate"
                label="到期日"
                rules={[{ required: true }]}
              >
                <DateField
                  minDate={dayjs(newStartDate)
                    .add(1, 'day')
                    .format('YYYY-MM-DD')}
                />
              </Form.Item>
              <Form.Item
                name="autoRenew"
                label="到期自动续住"
                valuePropName="checked"
              >
                <Switch />
              </Form.Item>
            </>
          )}
          <Form.Item
            name="collectFirst"
            label="同时结清新房首期租金及附加费"
            valuePropName="checked"
            description="关闭后新房首期账单保留待收。"
          >
            <Switch />
          </Form.Item>
        </div>
      </Form.Section>
      <Form.Section title="租金与押金">
        <div className={styles.pair}>
          <Form.Item
            name="rentAmount"
            label="新租约月租金（元）"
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
      </Form.Section>
      <Form.Section title="入住表底">
        <div className={styles.pair}>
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
      </Form.Section>
    </div>
  );
}
