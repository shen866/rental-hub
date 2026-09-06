import { Alert, DatePicker, Form, InputNumber, Radio } from 'antd';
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

/** 两种互斥租金模式；日租独立定价，转换范围显式展示和提交。 */
export default function RentSettlementFields({
  startDate,
  terminateDate,
}: {
  startDate: string;
  terminateDate: Dayjs;
}) {
  const form = Form.useFormInstance();
  const mode = Form.useWatch('rentSettlementMode', form) as
    TerminateLeaseDto['rentSettlementMode'] | undefined;
  const dailyRent = Form.useWatch('dailyRent', form) as number | undefined;
  const dailyStart = Form.useWatch('dailyRentStartDate', form) as
    Dayjs | undefined;
  const days = dailyStart
    ? terminateDate.startOf('day').diff(dailyStart.startOf('day'), 'day') + 1
    : 0;
  return (
    <>
      <Form.Item
        name="rentSettlementMode"
        label="租金结算方式"
        initialValue="MONTHLY"
      >
        <Radio.Group
          onChange={(event) => {
            if (event.target.value === 'DAILY') {
              form.setFieldValue(
                'dailyRentStartDate',
                lastRentalMonthStart(startDate, terminateDate),
              );
            } else {
              form.setFieldsValue({
                dailyRent: undefined,
                dailyRentStartDate: undefined,
              });
            }
          }}
        >
          <Radio.Button value="MONTHLY">按月结算</Radio.Button>
          <Radio.Button value="DAILY">转日租结算</Radio.Button>
        </Radio.Group>
      </Form.Item>
      {mode === 'DAILY' ? (
        <>
          <Form.Item
            name="dailyRentStartDate"
            label="转日租起始日"
            rules={[{ required: true, message: '请选择转日租起始日' }]}
            extra="默认最后一个租赁月；可选择起租日或其他租赁月起始日，转换至退租日（当天计费）。"
          >
            <DatePicker
              style={{ width: '100%' }}
              disabledDate={(date) => {
                if (
                  date.isBefore(dayjs(startDate), 'day') ||
                  date.isAfter(terminateDate, 'day')
                )
                  return true;
                return !date.isSame(
                  lastRentalMonthStart(startDate, date),
                  'day',
                );
              }}
            />
          </Form.Item>
          <Form.Item
            name="dailyRent"
            label="独立日租金（元/天）"
            rules={[{ required: true, message: '请输入独立日租金' }]}
          >
            <InputNumber min={0.01} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            title="转换区间按日租金重算，已付租金多退少补"
            description={
              dailyRent && days > 0
                ? `${days} 天 × ${dailyRent} 元/天 = ${(days * dailyRent).toFixed(2)} 元；最终补退金额由后端核对原账单及付款后确定。`
                : '日租金独立定价，不使用月租金除以天数。'
            }
          />
        </>
      ) : (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title="按完整租赁月收租"
          description="退租所在月收完整月租，提前退租不退当月租金；未付或部分付款仍需补齐，不重复生成已出账房租。"
        />
      )}
    </>
  );
}
