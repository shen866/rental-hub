import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import MeterReadingCard from './MeterReadingCard';
import ModuleLayout from './ModuleLayout';

export default function MeterReadingsPage() {
  const { readings, loading, readingsError, retry } = useRentalData();

  return (
    <ModuleLayout
      title="抄表任务"
      eyebrow="METER READING"
      heading={`${readings.length} 项读数待录入`}
      description="按房间独立提交，保存后自动重算关联账单。"
    >
      <section className="reading-list">
        <ListState
          loading={loading}
          error={readingsError}
          onRetry={() => void retry()}
          empty={!readings.length}
        />
        {readings.map((task) => (
          <MeterReadingCard task={task} key={task.taskId} />
        ))}
      </section>
    </ModuleLayout>
  );
}
