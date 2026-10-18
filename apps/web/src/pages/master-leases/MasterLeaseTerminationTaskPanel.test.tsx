import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useMasterLeasesControllerGetTerminationTask,
  useMasterLeasesControllerRetryTerminationTask,
} from '@rental-hub/api-client';
import type { MasterLeaseTerminationTaskDto } from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  renderWithProviders,
} from '../../test/utils';
import { MasterLeaseTerminationTaskPanel } from './MasterLeaseTerminationTaskPanel';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useMasterLeasesControllerGetTerminationTask: vi.fn(),
    useMasterLeasesControllerRetryTerminationTask: vi.fn(),
  };
});

const baseTask: MasterLeaseTerminationTaskDto = {
  taskId: 'task-1',
  masterLeaseId: 'ml-1',
  status: 'SUCCEEDED',
  currentStep: 'DONE',
  error: null,
  checkoutId: 'c2',
  settlementId: 's1',
  createdAt: '2026-10-18T00:00:00.000Z',
  startedAt: '2026-10-18T00:00:01.000Z',
  completedAt: '2026-10-18T00:00:02.000Z',
  steps: [
    {
      stepKey: 'lease:l1',
      stepType: 'LEASE',
      leaseId: 'l1',
      roomNo: '101',
      status: 'SUCCEEDED',
      checkoutId: 'c1',
      error: null,
    },
    {
      stepKey: 'master-lease',
      stepType: 'MASTER_LEASE',
      leaseId: null,
      roomNo: null,
      status: 'SUCCEEDED',
      checkoutId: 'c2',
      error: null,
    },
  ],
};

describe('MasterLeaseTerminationTaskPanel', () => {
  it('展示整体进度与逐租约步骤', () => {
    const query = createQueryMock(baseTask);
    vi.mocked(useMasterLeasesControllerGetTerminationTask).mockImplementation(
      query.hook as never,
    );
    vi.mocked(useMasterLeasesControllerRetryTerminationTask).mockImplementation(
      createMutationMock().hook as never,
    );

    renderWithProviders(<MasterLeaseTerminationTaskPanel taskId="task-1" />);

    expect(screen.getByText('强制清退进度')).toBeInTheDocument();
    expect(screen.getByText('租约退租 · 101')).toBeInTheDocument();
    expect(screen.getByText('拿房合同终止')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull();
  });

  it('失败任务展示错误并提供重试', async () => {
    const failedTask: MasterLeaseTerminationTaskDto = {
      ...baseTask,
      status: 'FAILED',
      error: '后续租约失败',
      completedAt: null,
      steps: [
        baseTask.steps[0],
        {
          ...baseTask.steps[1],
          status: 'FAILED',
          checkoutId: null,
          error: '后续租约失败',
        },
      ],
    };
    const query = createQueryMock(failedTask);
    vi.mocked(useMasterLeasesControllerGetTerminationTask).mockImplementation(
      query.hook as never,
    );
    const retry = createMutationMock();
    vi.mocked(useMasterLeasesControllerRetryTerminationTask).mockImplementation(
      retry.hook as never,
    );

    renderWithProviders(<MasterLeaseTerminationTaskPanel taskId="task-1" />);

    expect(screen.getByText('清退执行失败')).toBeInTheDocument();
    expect(screen.getAllByText('后续租约失败').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(retry.mutate).toHaveBeenCalledWith({ taskId: 'task-1' });
  });
});
