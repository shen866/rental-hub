import { Alert, Form, InputNumber, Radio } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { type TerminateLeaseDto } from '@rental-hub/api-client';

/** 从起租日锚定最后一个租赁月，月底经过二月后仍恢复原起租日。 */
export function lastRentalMonthStart(startDate: string, terminateDate: Dayjs) {
  const start = dayjs(startDate);
  let month = Math.max(
    0,
    (terminateDate.year() - start.year()) * 12 +
      terminateDate.month() -
      start.month(),
  );
  if (start.add(month, 'month').isAfter(terminateDate, 'day')) month -= 1;
  return start.add(Math.max(0, month), 'month');
}

/** 两种互斥租金模式；日租独立定价，起始日由租约整月划分自动推导（无需手填）。 */
export default function RentSettlementFields({
  startDate,
  terminateDate,
  allowDaily = true,
}: {
  startDate: string;
  terminateDate: Dayjs;
  allowDaily?: boolean;
}) {
  const form = Form.useFormInstance();
  const mode = Form.useWatch('rentSettlementMode', form) as
    TerminateLeaseDto['rentSettlementMode'] | undefined;
  const dailyRent = Form.useWatch('dailyRent', form) as number | undefined;
  const dailyStart = lastRentalMonthStart(startDate, terminateDate);
  const days =
    terminateDate.startOf('day').diff(dailyStart.startOf('day'), 'day') + 1;
  return (
    <>
      <Form.Item
        name="rentSettlementMode"
        label="租金结算方式"
        initialValue="MONTHLY"
      >
        <Radio.Group
          onChange={(event) => {
            if (event.target.value !== 'DAILY') {
              form.setFieldValue('dailyRent', undefined);
            }
          }}
        >
          <Radio.Button value="MONTHLY">按月结算</Radio.Button>
          {allowDaily && <Radio.Button value="DAILY">转日租结算</Radio.Button>}
        </Radio.Group>
      </Form.Item>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title={
          mode === 'DAILY'
            ? '转日租结算：不满一个月的按日租结算'
            : '按月结算：不满一个月按一个月收取租金'
        }
        description={
          mode === 'DAILY'
            ? dailyRent && days > 0
              ? `${days} 天 × ${dailyRent} 元/天 = ${(days * dailyRent).toFixed(2)} 元；最终补退金额由后端核对原账单及付款后确定。`
              : '日租金独立定价，不使用月租金除以天数。'
            : '退租所在月收完整月租，提前退租不退当月租金；未付或部分付款仍需补齐，不重复生成已出账房租。'
        }
      />
      {mode === 'DAILY' && (
        <>
          <Form.Item label="转日租起始日">
            <span>{dailyStart.format('YYYY-MM-DD')}</span>
            <span className="ux-note" style={{ marginLeft: 8 }}>
              按整月划分自动推导，超出整月的天数按日租计费
            </span>
          </Form.Item>
          <Form.Item
            name="dailyRent"
            label="独立日租金（元/天）"
            rules={[{ required: true, message: '请输入独立日租金' }]}
          >
            <InputNumber min={0.01} precision={2} style={{ width: '100%' }} />
          </Form.Item>
        </>
      )}
    </>
  );
}
