import workflowStyles from '../../styles/workflow.module.css';

export const leaseStepTitles = ['租客与租期', '租金与押金', '入住情况'];

/** 签约和换房共用三段租约填写进度。 */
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
