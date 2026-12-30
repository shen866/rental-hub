import { useState } from 'react';
import {
  Button,
  Card,
  Choice,
  DateField,
  Disclosure,
  Flex,
  FormItem,
  Grid,
  Info,
  Tag,
  TextInput,
} from '../../../src/components/ui';
import { PaymentMethodField } from '../../../src/components/business/PaymentMethodField';

export const apt = '青松公寓';
export const room = apt + ' · 302 室';
export const money = (n: number) =>
  '¥' +
  n.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const choices = (labels: string[]) =>
  labels.map((label) => ({ label, value: label }));

/** 联系信息使用同一输入方式，保留各业务身份和校验范围。 */
export function Contact({ entry, adding }: { entry: string; adding: boolean }) {
  const owner = adding || entry === '房东档案';
  const editing = !adding && entry.endsWith('档案');
  const signing = entry === '签订租约';
  const name = owner
    ? '姓名'
    : entry === '带看登记'
      ? '意向租客'
      : entry === '房间预订'
        ? '联系人'
        : '租客姓名';
  const [phone, set] = useState(editing || signing ? '13800000000' : '');
  const [touched, touch] = useState(false);
  const pattern = signing ? '1[3-9][0-9]{9}' : '1[0-9]{10}';
  return (
    <>
      <Card stack>
        <h3>
          {owner
            ? '基本信息'
            : entry === '房间预订'
              ? '预订联系人'
              : '租客信息'}
        </h3>
        <TextInput
          name="姓名"
          label={name}
          placeholder={'请输入' + name}
          required
          pattern=".*\S.*"
          maxLength={signing ? 32 : 100}
          defaultValue={editing || signing ? (owner ? '周女士' : '李明') : ''}
        />
        <TextInput
          name="手机号"
          type="tel"
          label="手机号"
          placeholder="请输入11位手机号"
          maxLength={11}
          value={phone}
          pattern={pattern}
          required
          onBlur={() => touch(true)}
          onChange={(e) => set(e.target.value)}
          error={
            touched && !new RegExp('^' + pattern + '$').test(phone)
              ? '请输入正确的 11 位手机号'
              : undefined
          }
        />
      </Card>
      {(owner || editing) && (
        <Disclosure card open={editing} summary="补充信息（选填）">
          <Grid columns={1}>
            <TextInput label="证件号码" name="证件号码" />
            {owner ? (
              <>
                <TextInput
                  label="开户行"
                  name="开户行"
                  defaultValue={editing ? '示例银行城南支行' : ''}
                />
                <TextInput
                  label="银行账号"
                  name="银行账号"
                  inputMode="numeric"
                />
              </>
            ) : (
              <TextInput label="紧急联系人" name="紧急联系人" />
            )}
            <TextInput label="备注" name="备注" multiline rows={2} />
          </Grid>
        </Disclosure>
      )}
    </>
  );
}

/** 只演示已有待接管合同。 */
export function Contract() {
  return (
    <Card stack>
      <Flex justify="space-between" align="center">
        <h2>{apt}</h2>
        <Tag tone="warning">待接管</Tag>
      </Flex>
      <div>
        <Info label="房东">周女士</Info>
        <Info label="合同开始日">2026-01-01</Info>
        <Info label="合同结束日">2028-12-31</Info>
        <Info label="每月租金">{money(20000)}</Info>
        <Info label="房东押金">{money(40000)}</Info>
      </div>
      <small>
        请核对合同并确认已完成实际交接。接管后公寓进入运营状态，可办理出租。
      </small>
    </Card>
  );
}

/** 公寓默认价格可留空，合同价格必填。 */
export function Rates({ entry }: { entry: string }) {
  const sign = entry === '签订租约';
  return (
    <Card stack>
      <h3>{sign ? '合同水电单价' : '默认水电单价（选填）'}</h3>
      <Grid columns={2}>
        {['水费（元/吨）', '电费（元/度）'].map((label, i) => (
          <TextInput
            key={label}
            label={label}
            name={label}
            decimal
            min={0.01}
            max={99999999.99}
            required={sign}
            placeholder={sign ? '请输入' : '未设置'}
            defaultValue={entry === '新建公寓' ? '' : i ? '1.20' : '4.50'}
          />
        ))}
      </Grid>
      <small>
        {sign
          ? '已带入公寓默认单价，调整仅对本租约生效。'
          : '仅供后续新签租约自动带入，不影响已有租约。'}
      </small>
    </Card>
  );
}

/** 换房原房终值有下限，新房底数从零起。 */
export function Readings({ entry }: { entry: string }) {
  const hand = entry === '办理换房';
  const plan = entry === '计划换房';
  return (
    <>
      {hand && (
        <Card stack>
          <h3>原房 · 302 室</h3>
          <small>上期水表 125 吨 · 电表 386 度</small>
          <Grid columns={2}>
            {['水表终值（吨）', '电表终值（度）'].map((label, i) => (
              <TextInput
                key={label}
                name={label}
                label={label}
                decimal
                min={i ? 386 : 125}
                required
                placeholder={i ? '≥ 386' : '≥ 125'}
              />
            ))}
          </Grid>
        </Card>
      )}
      <Card stack>
        <h3>
          {hand || plan ? '新房 · 506 室' : '入住底数'}
          {plan ? '（选填）' : ''}
        </h3>
        <Grid columns={2}>
          {['水表底数（吨）', '电表底数（度）'].map((label, i) => (
            <TextInput
              key={label}
              name={label}
              label={label}
              decimal
              min={0}
              required={!plan}
              defaultValue={hand ? (i ? 261 : 82) : ''}
              placeholder="请输入"
            />
          ))}
        </Grid>
        <small>
          {plan
            ? '可在实际交接时补录。'
            : hand
              ? '已带入换房计划中的底数，请按现场读数核对。'
              : '读数可为 0，作为入住后的计费起点。'}
        </small>
      </Card>
    </>
  );
}

/** 以分为单位试算未退押金。 */
export function Keys() {
  const [refund, set] = useState('100.00');
  const cents = 10000 - Math.round(Number(refund) * 100);
  return (
    <Card stack>
      <Flex justify="space-between" align="center">
        <h3>钥匙交接</h3>
        <small>持有 2 把 · 押金 ¥100.00</small>
      </Flex>
      <Grid columns={2}>
        <TextInput
          name="交还钥匙（把）"
          label="交还钥匙（把）"
          type="number"
          step={1}
          min={0}
          max={2}
          defaultValue={2}
          required
        />
        <TextInput
          name="退还押金（元）"
          label="退还押金（元）"
          decimal
          value={refund}
          min={0}
          max={100}
          required
          onChange={(e) => set(e.target.value)}
        />
      </Grid>
      <div aria-live="polite">
        <Info label="扣除押金">
          {refund && cents >= 0 && cents <= 10000 ? money(cents / 100) : '—'}
        </Info>
      </div>
      <small>未退部分将扣除，请按实际交接填写。</small>
      <TextInput label="交接说明（选填）" name="交接说明" multiline rows={2} />
    </Card>
  );
}

/** 签约从目录选取，履约可自定义，换房保留原费用名称。 */
export function Fees({ entry }: { entry: string }) {
  const sign = entry === '签订租约';
  const move = entry === '办理换房';
  const rates: Record<string, string> = {
    物业管理费: '100',
    网络费: '60',
    卫生费: '30',
  };
  const [rows, set] = useState([
    {
      id: 1,
      name: sign ? '' : move ? '物业管理费' : '',
      amount: move ? '100' : '',
    },
  ]);
  const total =
    rows.reduce((s, r) => s + Math.round(Number(r.amount) * 100), 0) / 100;
  return (
    <Card stack>
      <h3>{move ? '原合同附加费' : '每月附加费'}</h3>
      {rows.map(({ id, name, amount }, i) => {
        const change = (name: string, amount: string) =>
          set(rows.map((r) => (r.id === id ? { id, name, amount } : r)));
        const label = '费用名称';
        return (
          <div key={id}>
            <Grid columns={2}>
              {sign ? (
                <FormItem label={label}>
                  <Choice
                    name={'费用 ' + (i + 1)}
                    label={label}
                    value={name}
                    onChange={(v) => change(v, rates[v])}
                    required
                    options={[
                      { label: '请选择', value: '', disabled: true },
                      ...choices(Object.keys(rates)).map((o) => ({
                        ...o,
                        disabled:
                          o.value !== name &&
                          rows.some((r) => r.name === o.value),
                      })),
                    ]}
                  />
                </FormItem>
              ) : (
                <TextInput
                  name={'费用 ' + (i + 1)}
                  label={label}
                  required
                  pattern=".*\S.*"
                  maxLength={50}
                  readOnly={move}
                  placeholder="输入名称"
                  value={name}
                  onChange={(e) => change(e.target.value, amount)}
                />
              )}
              <TextInput
                label="每月金额（元）"
                name={'月金额 ' + (i + 1)}
                decimal
                required
                value={amount}
                min={move ? 0 : 0.01}
                onChange={(e) => change(name, e.target.value)}
              />
            </Grid>
            {sign && (
              <Button
                appearance="link"
                icon="Trash"
                onClick={() => set(rows.filter((r) => r.id !== id))}
              >
                移除此项
              </Button>
            )}
          </div>
        );
      })}
      {sign && rows.length < 3 && (
        <Button
          appearance="soft"
          icon="Add"
          onClick={() =>
            set([
              ...rows,
              {
                id: Math.max(0, ...rows.map((r) => r.id)) + 1,
                name: '',
                amount: '',
              },
            ])
          }
        >
          添加费用
        </Button>
      )}
      <Info label="每月合计">
        {rows.every((r) => r.amount && Number(r.amount) >= 0)
          ? money(total)
          : '—'}
      </Info>
      <small>
        {move
          ? '原合同每季度 ¥300.00，已折算为每月金额。填 0 停收。'
          : sign
            ? '选择费用后自动带入默认单价，可修改金额。'
            : '新增约定费用从今天或未来起租日开始生效。'}
      </small>
    </Card>
  );
}

/** 流水入口可选择目标公寓，支出管理沿用原公寓。 */
export function Expense({ entry }: { entry: string }) {
  const [paid, toggle] = useState(false);
  const [error, warn] = useState('');
  return (
    <>
      <Card stack>
        {entry === '收支流水' ? (
          <FormItem label="所属公寓">
            <Choice
              name="公寓"
              label="所属公寓"
              defaultValue={apt}
              options={choices([apt, '云杉公寓'])}
            />
          </FormItem>
        ) : (
          <Info label="所属公寓">{apt}</Info>
        )}
        <TextInput
          label="支出事项"
          name="支出事项"
          required
          pattern=".*\S.*"
          placeholder="例如，楼道灯维修"
        />
        <FormItem label="分类">
          <Choice
            name="分类"
            label="分类"
            options={choices([
              '维修维护',
              '卫生清洁',
              '水电费用',
              '装修改造',
              '商务活动',
              '清洁保洁',
              '中介服务',
              '赔偿与损失',
              '其他',
              '其他支出',
            ])}
            defaultValue="其他支出"
          />
        </FormItem>
        <TextInput
          name="支出金额（元）"
          label="支出金额（元）"
          required
          min={0.01}
          decimal
          placeholder="0.00"
        />
        <TextInput label="收款方" name="收款方" />
        <Grid columns={2}>
          <DateField
            name="发生日"
            label="发生日"
            showLabel
            defaultValue="2026-12-23"
            required
          />
          <DateField name="到期日" label="到期日" showLabel />
        </Grid>
      </Card>
      <Card stack>
        <TextInput name="凭证号" label="凭证号" />
        <TextInput
          type="file"
          label="上传凭证（PNG、JPEG、WebP，最多 10 MB）"
          accept="image/png,image/jpeg,image/webp"
          error={error || undefined}
          onChange={(e) => {
            const f = e.target.files?.[0];
            const msg =
              f &&
              (f.size > 10485760 ||
                !['image/png', 'image/jpeg', 'image/webp'].includes(f.type))
                ? '请选择符合格式和大小的图片'
                : '';
            warn(msg);
            e.target.setCustomValidity(msg);
          }}
        />
        <TextInput label="备注" name="备注" multiline rows={2} />
      </Card>
      <Card stack>
        <TextInput
          label="已实际付款"
          type="checkbox"
          checked={paid}
          onChange={(e) => toggle(e.target.checked)}
        />
        {paid && <PaymentMethodField label="付款方式" />}
        <small>
          {paid ? '将同时记录支出和付款流水。' : '保存后生成待付记录。'}
        </small>
      </Card>
    </>
  );
}
