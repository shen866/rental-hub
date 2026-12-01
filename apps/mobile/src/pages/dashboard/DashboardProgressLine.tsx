import { ProgressBar } from 'antd-mobile';
import dashboardProgressLineStyles from './DashboardProgressLine.module.css';
import metricStyles from '../../styles/metric.module.css';

const PERCENT_BASE = 100;
const ROUNDING_FACTOR = 10;

/** 展示单项经营比例及对应金额或数量。 */
export default function DashboardProgressLine({
  label,
  text,
  ratio,
}: {
  label: string;
  text: string;
  ratio: number | null;
}) {
  return (
    <div className={dashboardProgressLineStyles.dashboardProgressLine}>
      <div className={dashboardProgressLineStyles.actions}>
        <span>{label}</span>
        <span className={metricStyles.metricLabel}>{text}</span>
      </div>
      {ratio !== null && (
        <ProgressBar
          percent={
            Math.round(ratio * PERCENT_BASE * ROUNDING_FACTOR) / ROUNDING_FACTOR
          }
        />
      )}
    </div>
  );
}
