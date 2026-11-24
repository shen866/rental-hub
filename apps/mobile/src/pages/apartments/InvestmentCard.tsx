import { ActionSheet, Card, Dialog } from 'antd-mobile';
import { AppstoreOutline, MoreOutline, RightOutline } from 'antd-mobile-icons';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import IconActionButton from '../../components/IconActionButton';
import EntityMetrics from '../../components/EntityMetrics';
import {
  buildModel,
  investmentSummary,
  scenarioToInputs,
} from '@rental-hub/investment-model';
import styles from './InvestmentCard.module.css';

/** 投资方案卡片展示核心收益指标，点击卡片可直接查看详情，维护操作通过更多菜单打开。 */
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
        { key: 'edit', text: '编辑方案' },
        { key: 'delete', text: '删除方案', danger: true },
      ],
      onAction: ({ key }) => {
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
    <Card className={styles.investmentCard} bodyClassName={styles.cardBody}>
      <article>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.clickable}
            aria-label={`查看测算结果 ${scenario.name}`}
            onClick={onOpen}
          >
            <span className={styles.cardHeader}>
              <span className={styles.investmentIcon}>
                <AppstoreOutline aria-hidden="true" />
              </span>
              <span className={styles.investmentIdentity}>
                <strong>{scenario.name}</strong>
                <span>持有 {scenario.holdingYears} 年</span>
              </span>
              <RightOutline aria-hidden="true" />
            </span>
          </button>
          {canManage && (
            <IconActionButton
              label={`管理方案 ${scenario.name}`}
              icon={<MoreOutline />}
              onClick={openActions}
            />
          )}
        </div>
        <EntityMetrics
          items={investmentSummary(
            buildModel(scenarioToInputs(scenario)),
          ).slice(2)}
        />
      </article>
    </Card>
  );
}
