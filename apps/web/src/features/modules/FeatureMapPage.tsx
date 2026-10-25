import ModuleLayout from './ModuleLayout';

const groups = [
  [
    '资产与拿房',
    '公寓与房间管理、实际交付、经营状态、表计、拿房合同与房东押金。',
  ],
  ['租客与租约', '租客档案、签约、合同照片、押金结转、退租与验收结算。'],
  ['账单与收款', '按租约出账、水电补录、收款自动分摊、退付、核销与流水冲正。'],
  ['房东与应付', '房东档案、到期应付、手工费用、房东水电与付款记录。'],
  ['财务与经营', '收付流水、双方押金台账、经营概览、单公寓对账与投资测算。'],
  ['组织与数据', '首次初始化、成员与角色权限、Excel 数据迁入与系统导出。'],
];

export default function FeatureMapPage() {
  return (
    <ModuleLayout title="功能地图" eyebrow="CAPABILITY MAP">
      <section className="feature-map">
        <p className="feature-lead">
          围绕公寓资产运营的完整业务闭环，移动端优先承载高频任务，复杂配置保留清晰入口。
        </p>
        {groups.map(([title, description], index) => (
          <div key={title}>
            <span>0{index + 1}</span>
            <section>
              <h3>{title}</h3>
              <p>{description}</p>
            </section>
          </div>
        ))}
      </section>
    </ModuleLayout>
  );
}
