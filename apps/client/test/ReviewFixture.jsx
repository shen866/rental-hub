import { ReadingWalk } from '../src/pages/meter-readings/ReadingWalk';
import { PeriodComparison } from '../src/pages/ledger/PeriodComparison';
import DashboardPage from '../src/pages/dashboard/DashboardPage';
import { Entry } from '../src/auth/entry';
import { QuickActions } from '../src/pages/dashboard/QuickActions';
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom';
import { today } from '@rental-hub/ui/calendar';
import {
  DashboardLayout,
  DashboardMain,
} from '../src/pages/dashboard/DashboardLayout';
import { Overview } from '../src/pages/dashboard/Overview';
import { ReviewSummary } from '../src/pages/dashboard/ReviewSummary';
import { createRoot } from 'react-dom/client';
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { Drawer, FeedbackProvider } from '@rental-hub/ui';
import { scopeBinding } from '../../../packages/api-client/src/custom-instance';
import { TaskScope } from '../src/auth/useScope';
import { RoomReviewLinks } from '../src/pages/ledger/RoomReviewLinks';
import Assignment from '../src/pages/team/Assignment';
import '../src/global.css';

localStorage.setItem('token', 'fixture');
const apartmentId = 'test';
const scope = {
  apartments: [
    {
      apartmentId,
      name: '测试公寓',
      permissions: ['ledger:rooms', 'ledger:evidence', 'ledger:copy'],
    },
  ],
  queryKey: ['fixture'],
  enter: async () => ({
    request: scopeBinding(() => true).request({
      apartmentId,
      token: 'fixture',
      membershipId: 'test',
      memberVersion: 1,
      accessVersion: 1,
    }),
  }),
};

const roles = [
  'partner',
  'partner_r',
  'partner_e',
  'partner_re',
  'partner_ec',
  'partner_rec',
].map((code) => ({
  code,
  name: code,
  id: code,
  assignable: true,
  permissions: ['ledger:view'],
}));
const client = new QueryClient({
  defaultOptions: { queries: { staleTime: Infinity } },
});
const period = today().slice(0, 7);
const mode = location.search;
if (mode === '?loading-rooms') {
  scope.apartments[0].permissions.push('room:view', 'lease:view', 'bill:view');
  client.setQueryData([...scope.queryKey, 'summary'], {
    scopeCount: 1,
    roomScopeCount: 1,
    leaseScopeCount: 1,
    billScopeCount: 1,
    vacant: 1,
    rooms: 3,
    occupiedRooms: 2,
    collectibleAmount: 100,
    apartments: [
      {
        apartmentId,
        apartmentName: '测试公寓',
        rooms: 3,
        occupiedRooms: 2,
        vacant: 1,
      },
    ],
  });
}
if (mode.startsWith('?loading')) onlineManager.setOnline(false);
else
  client.setQueryData([...scope.queryKey, 'review-summary', period], {
    report: mode === '?hidden' ? { ...scope, apartments: [] } : scope,
    failed: mode === '?partial' ? [{ name: '西楼' }] : [],
    rows: [
      {
        rows: [{ apartmentId, apartmentName: '测试公寓' }],
        grossProfit: 12345.67,
        received: 25000,
        paid: 12000,
        remaining: 500,
        totalRoomCount: 10,
        occupiedRoomCount: 8,
      },
    ],
  });
const tasks = ['302', '201'].map((roomNo) => ({
  roomNo,
  roomId: roomNo,
  taskId: roomNo,
  leaseId: roomNo,
  month: period,
  apartmentId,
  apartmentName: '测试公寓',
  floor: Number(roomNo[0]),
  previousWaterValue: 1,
  previousPowerValue: 1,
  currentWaterValue: null,
  currentPowerValue: null,
  nextWaterValue: null,
  nextPowerValue: null,
}));
if (mode.startsWith('?compare')) {
  for (const month of ['2026-12', '2027-01']) {
    const receivable = month === '2026-12' ? 100 : 150;
    client.setQueryData([...scope.queryKey, apartmentId, 'journal', month], {
      entries: [],
      totals: {
        apartmentId,
        period: month,
        receivable,
        payable: 50,
        grossProfit: receivable - 50,
        writeOffLoss: 0,
        expectedPayable: 0,
        expectedReceivable: 0,
        utilityDiff: 0,
        vacancyCost: null,
        received: 0,
        paid: 0,
        tenantDepositNet: 0,
        landlordDepositNet: 0,
        billProgress: { receivable: 0, payable: 0 },
      },
    });
  }
}
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={client}>
    <TaskScope value={scope}>
      <FeedbackProvider>
        {mode && mode !== '?assign' ? (
          <MemoryRouter>
            <Routes>
              <Route
                element={
                  <Outlet context={{ scope, selection: { type: 'ALL' } }} />
                }
              >
                <Route
                  path="/"
                  element={
                    <main className="tw:p-md">
                      {mode === '?walk' ? (
                        <ReadingWalk
                          rows={tasks}
                          close={() => window.close()}
                          back={() => window.close()}
                        />
                      ) : mode === '?compare' ? (
                        <PeriodComparison
                          period="2027-01"
                          base="2026-12"
                          apt=""
                        />
                      ) : mode === '?loading-dashboard' ||
                        mode === '?loading-rooms' ? (
                        <Entry value={(panel) => (document.title = panel)}>
                          <DashboardPage />
                        </Entry>
                      ) : mode.endsWith('partner') ? (
                        <ReviewSummary only />
                      ) : (
                        <DashboardLayout>
                          <DashboardMain>
                            <Overview
                              date={today()}
                              metrics={['空置房间', '待收金额', '近期到期'].map(
                                (label, i) => ({
                                  label,
                                  value: ['3 间', '¥6,200', '2 份'][i],
                                }),
                              )}
                            />
                            <ReviewSummary only={false} />
                          </DashboardMain>
                          <QuickActions
                            items={[
                              '登记收款',
                              '创建租约',
                              '水电抄表',
                              '工单与退房',
                            ].map((label, i) => ({
                              id: label,
                              label,
                              icon: ['Charge', 'Sign', 'Meter', 'Tasks'][i],
                            }))}
                          />
                        </DashboardLayout>
                      )}
                    </main>
                  }
                />
                <Route path="/ledger" element={<span>完整月报页面</span>} />
              </Route>
            </Routes>
          </MemoryRouter>
        ) : mode ? (
          <Drawer title="调整岗位" onClose={() => window.close()}>
            <Assignment
              roles={roles}
              member={{ roleId: 'partner', additionalRoleIds: [] }}
              save={(value) => (document.title = value.roleId)}
            />
          </Drawer>
        ) : (
          <RoomReviewLinks />
        )}
      </FeedbackProvider>
    </TaskScope>
  </QueryClientProvider>,
);
