import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import {
  Button,
  Card,
  Disclosure,
  FeedbackProvider,
  Grid,
  Flex,
  Icon,
  Segments,
  Tag,
  TextInput,
  type IconName,
} from '../../../src/components/ui';
import { Task } from './Task';
import '../../../src/global.css';
import './review.css';

const stages = ['第一阶段', '第二阶段', '第三阶段'];
const tasks: {
  stage: number;
  title: string;
  icon: IconName;
  hint: string;
  entries: string[];
}[] = [
  {
    stage: 1,
    title: '新增房东',
    icon: 'PersonAdd',
    hint: '填写姓名和手机号，可展开补充信息。试试从接管流程保存并带回房东。',
    entries: ['拿房接管', '房东档案'],
  },
  {
    stage: 1,
    title: '确认接管',
    icon: 'Handover',
    hint: '核对房东、合同期限和金额，确认后查看公寓运营状态。',
    entries: ['公寓详情', '拿房合同详情'],
  },
  {
    stage: 2,
    title: '水电单价',
    icon: 'Manage',
    hint: '对比公寓默认单价与签约单价的必填规则。',
    entries: ['新建公寓', '编辑公寓', '公寓配置', '签订租约'],
  },
  {
    stage: 2,
    title: '水电底数',
    icon: 'Meter',
    hint: '对比入住、计划换房与实际交接的读数要求。',
    entries: ['签订租约', '计划换房', '办理换房'],
  },
  {
    stage: 2,
    title: '钥匙交接',
    icon: 'Key',
    hint: '默认全数归还、全额退款。修改实退金额查看扣除额。',
    entries: ['退房结算', '换房交接'],
  },
  {
    stage: 2,
    title: '姓名与手机号',
    icon: 'Phonebook',
    hint: '试填不完整的手机号，核对校验提示和已有信息回填。',
    entries: ['带看登记', '房间预订', '签订租约', '租客档案', '房东档案'],
  },
  {
    stage: 3,
    title: '每月附加费',
    icon: 'Extra',
    hint: '选择费用带入单价，或试填自定义费用与换房折算金额。',
    entries: ['签订租约', '租约详情', '办理换房'],
  },
  {
    stage: 3,
    title: '登记支出',
    icon: 'Outgo',
    hint: '选择公寓、切换实际付款，比较保存后返回的页面。',
    entries: ['收支流水', '支出管理'],
  },
];
/** 每个入口都使用独立示例，关闭后可重复体验。 */
function Review() {
  const [stage, select] = useState(
    stages[Number(location.hash.slice(1)) - 1] ?? stages[0],
  );
  const [scene, open] = useState<{ title: string; entry: string }>();
  const [dark, theme] = useState(
    matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const [fail, simulate] = useState(false);
  const index = stages.indexOf(stage) + 1;
  return (
    <main className="review">
      <Flex justify="space-between" align="center">
        <Flex align="center" gap="sm">
          <span className="mark">
            <Icon name="Building" size={23} />
          </span>
          <strong>RentalHub</strong>
          <Tag tone="info">交互原型</Tag>
        </Flex>
        <Button
          appearance="soft"
          size="compact"
          onClick={() => {
            document.documentElement.style.colorScheme = dark
              ? 'light'
              : 'dark';
            theme(!dark);
          }}
        >
          {dark ? '浅色' : '深色'}
        </Button>
      </Flex>
      <h1>业务表单评审</h1>
      <p>选择入口，对照同一表单的交互。仅演示相关步骤，所有数据均为示例。</p>
      <Segments
        label="评审阶段"
        value={stage}
        items={stages.map((value) => ({ value, label: value }))}
        onChange={(v) => {
          select(v);
          history.replaceState(null, '', '#' + (stages.indexOf(v) + 1));
        }}
      />
      <div className="cases">
        {tasks
          .filter((t) => t.stage === index)
          .map((t) => (
            <Card stack key={t.title}>
              <Flex align="center" gap="md">
                <span className="mark">
                  <Icon name={t.icon} size={22} />
                </span>
                <h2>{t.title}</h2>
              </Flex>
              <p>{t.hint}</p>
              <div className="entries">
                {t.entries.map((entry) => (
                  <Button
                    appearance="soft"
                    key={entry}
                    onClick={() => open({ title: t.title, entry })}
                  >
                    {entry}
                  </Button>
                ))}
              </div>
            </Card>
          ))}
      </div>
      <div className="tools">
        <TextInput
          label="模拟下一次提交失败"
          type="checkbox"
          checked={fail}
          onChange={(e) => simulate(e.target.checked)}
        />
        <small>关闭任务后重置示例</small>
      </div>
      <Disclosure card summary="跨入口表单规范（待确认）">
        <Grid columns={1}>
          <h3>任务与返回</h3>
          <p>
            同一任务共用标题、字段顺序、输入控件与提交按钮。已选对象直接展示，未选对象先选择。返回上一步保留填写内容，关闭退出整个任务。
          </p>
          <h3>成对录入</h3>
          <p>
            水、电依次排在左右两列。数量与金额、费用名称与月金额、开始与结束日期也采用等宽双列。单位放在标签内，限制、影响和试算结果单独展示。
          </p>
          <h3>校验与提交</h3>
          <p>
            保留不同业务的必填条件、权限、金额精度与生效规则。提交按钮固定在底部，提交期间禁止重复操作。失败时保留输入，成功后刷新来源页面。
          </p>
          <h3>本次需确认</h3>
          <p>
            换房和退房均默认带入全部钥匙及可退押金，由经办人按实际情况修改。登记支出后，从流水进入的返回流水，从支出管理进入的查看应付详情。
          </p>
        </Grid>
      </Disclosure>
      {scene && (
        <Task
          {...scene}
          fail={fail}
          consume={() => simulate(false)}
          close={() => open(undefined)}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(
  <FeedbackProvider>
    <Review />
  </FeedbackProvider>,
);
