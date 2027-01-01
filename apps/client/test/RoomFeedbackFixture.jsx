import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Drawer, FeedbackProvider } from '@rental-hub/ui';
import { scopeBinding } from '../../../packages/api-client/src/custom-instance';
import { TaskScope } from '../src/auth/useScope';
import { Batch } from '../src/pages/meter-readings/Batch';
import RoomDetails from '../src/pages/rooms/RoomDetails';
import '../src/global.css';

localStorage.setItem('token', 'fixture');
const apartmentId = 'test';
const scope = {
  apartments: [{ apartmentId, name: '测试公寓', permissions: [] }],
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
const rows = ['a', 'b'].map((taskId, i) => ({
  taskId,
  apartmentId,
  roomId: String(101 + i),
  roomNo: String(101 + i),
  month: '2026-12',
  previousWaterValue: 10,
  currentPowerValue: 30,
}));
const room = {
  ...rows[0],
  days: [
    {
      operation: 'OPERATING',
      occupancy: location.search === '?leased' ? 'OCCUPIED' : 'VACANT',
    },
  ],
};
const close = () => window.close();
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={new QueryClient()}>
    <TaskScope value={scope}>
      <FeedbackProvider>
        {location.search ? (
          <RoomDetails room={room} today="2026-12-01" close={close} />
        ) : (
          <Drawer title="抄表" onClose={close}>
            <Batch rows={rows} />
          </Drawer>
        )}
      </FeedbackProvider>
    </TaskScope>
  </QueryClientProvider>,
);
