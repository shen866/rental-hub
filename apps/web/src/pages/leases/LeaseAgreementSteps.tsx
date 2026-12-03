import workflowStyles from '../../styles/workflow.module.css';

export const leaseStepTitles = [
  '租客与租期',
  '租金与押金',
  '入住情况',
  '合同核对',
];

/** 展示签约填写及整份合同核对的进度。 */
export default function LeaseAgreementSteps({ step }: { step: number }) {
  return (
    <div
      className={workflowStyles.workflowStepIndicator}
      aria-label="租约填写步骤"
    >
      {leaseStepTitles.map((title, index) => (
        <span
          className={`${workflowStyles.workflowStep}${index === step ? ` ${workflowStyles.isCurrent}` : ''}${index < step ? ` ${workflowStyles.isComplete}` : ''}`}
          aria-current={index === step ? 'step' : undefined}
          key={title}
        >
          <span>{index + 1}</span>
          {title}
        </span>
      ))}
    </div>
  );
}
