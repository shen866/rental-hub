import { ActionSheet, Card, Dialog } from 'antd-mobile';
import { AppstoreOutline, RightOutline } from 'antd-mobile-icons';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import EntityMetrics from '../../components/EntityMetrics';
import {
  buildModel,
  investmentSummary,
  scenarioToInputs,
} from '@rental-hub/investment-model';
import styles from './InvestmentCard.module.css';

/** 投资方案卡片展示核心收益指标，详情和维护操作收进动作面板。 */
export default function InvestmentCard({
  scenario,
  canManage,
  onOpen,
  onEdit,
  onDelete,
}: {
  scenario: InvestmentScenarioDto;
  canManage: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const openActions = () => {
    let nextAction: (() => void) | undefined;
    ActionSheet.show({
      extra: scenario.name,
      cancelText: '取消',
      closeOnAction: true,
      actions: [
        { key: 'view', text: '查看测算结果' },
        ...(canManage
          ? [
              { key: 'edit', text: '编辑方案' },
              { key: 'delete', text: '删除方案', danger: true },
            ]
          : []),
      ],
      onAction: ({ key }) => {
        if (key === 'view') nextAction = onOpen;
        if (key === 'edit') nextAction = onEdit;
        if (key === 'delete') {
          nextAction = () => {
            void Dialog.confirm({
              content: `删除测算方案“${scenario.name}”？`,
            }).then((confirmed) => {
              if (confirmed) onDelete();
            });
          };
        }
      },
      afterClose: () => nextAction?.(),
    });
  };

  return (
    <div
      className={styles.clickable}
      role="button"
      tabIndex={0}
      aria-label={`处理测算方案 ${scenario.name}`}
      aria-haspopup="dialog"
      onClick={openActions}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openActions();
        }
      }}
    >
      <Card className={styles.investmentCard} bodyClassName={styles.cardBody}>
        <article>
          <header className={styles.cardHeader}>
            <span className={styles.investmentIcon}>
              <AppstoreOutline aria-hidden="true" />
            </span>
            <div className={styles.investmentIdentity}>
              <h3>{scenario.name}</h3>
              <p>持有 {scenario.holdingYears} 年</p>
            </div>
            <RightOutline aria-hidden="true" />
          </header>
          <EntityMetrics
            items={investmentSummary(
              buildModel(scenarioToInputs(scenario)),
            ).slice(2)}
          />
        </article>
      </Card>
    </div>
  );
}
