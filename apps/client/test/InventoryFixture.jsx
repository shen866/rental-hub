import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query';
import { FeedbackProvider, shiftDay } from '@rental-hub/ui';
import RoomsPage from '../src/pages/rooms/RoomsPage';
import { TaskScope } from '../src/auth/useScope';
import '../src/global.css';

onlineManager.setOnline(false);
const client = new QueryClient();
const scope = {
  apartments: [
    { apartmentId: 'a', name: '测试公寓', permissions: ['room:view'] },
  ],
  queryKey: ['fixture'],
};
const today = '2027-01-02';
const items = ['101', '102', '103', '201', '202'].map((no, i) => ({
  apartmentId: 'a',
  apartmentName: '测试公寓',
  roomNo: no,
  roomId: no,
  floor: Number(no[0]),
  days: [
    {
      day: today,
      operation: 'OPERATING',
      maintenance: i === 4 ? 'BLOCKING' : 'NONE',
      occupancy: i === 1 || i === 3 ? 'OCCUPIED' : 'VACANT',
      plan: i === 1 ? 'CHECKOUT' : 'NONE',
      planDate: i === 1 ? '2027-01-04' : undefined,
      booking: i === 2 ? 'RESERVED' : 'NONE',
      signing: i === 0 ? 'DIRECT' : 'NONE',
    },
  ],
}));
client.setQueryData(['fixture', 'rooms'], {
  pages: [{ items, scopeCount: 1, businessDay: today }],
  pageParams: [''],
});
client.setQueryData(['fixture', 'a', 'inventory'], {
  rooms: new Map(
    items.map(({ roomId }, i) => [
      roomId,
      { id: roomId, targetRent: 1500, layout: i % 2 ? '单间' : '一室一厅' },
    ]),
  ),
  rents: new Map(),
});
for (const days of [7, 14, 28, 60]) {
  const start = days === 60 ? shiftDay(today, -20) : today;
  client.setQueryData(
    ['fixture', 'a', 'calendar', start, days],
    new Map(
      items.map((r) => [
        r.roomId,
        Array.from({ length: days }, (_, i) => ({
          ...r.days[0],
          day: shiftDay(start, i),
        })),
      ]),
    ),
  );
}
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={client}>
    <TaskScope value={scope}>
      <FeedbackProvider>
        <MemoryRouter>
          <main className="tw:p-md">
            <RoomsPage />
          </main>
        </MemoryRouter>
      </FeedbackProvider>
    </TaskScope>
  </QueryClientProvider>,
);
