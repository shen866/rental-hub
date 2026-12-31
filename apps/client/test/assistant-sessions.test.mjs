import test from 'node:test';
import assert from 'node:assert/strict';
import {
  queryTopics,
  followUp,
} from '../src/pages/dashboard/assistantSessions.ts';

const buildings = [
  { name: '东楼', apartmentId: 'east' },
  { name: '西楼', apartmentId: 'west' },
];
const vacancy = { tools: ['vacancy'], time: 1 };
test('数据库恢复完整历史后仅传递已授权主题，不将历史原文和金额用于追问', () => {
  const history = [
    {
      input: '客户原文',
      apartmentId: 'east',
      reply: {
        answer: '空房 123 间',
        cards: [
          { status: 'ok', id: 'vacancy' },
          { status: 'unavailable', id: 'today' },
        ],
      },
    },
    { input: '维修', reply: { guide: true } },
  ];
  const snapshot = structuredClone(history);
  const context = queryTopics(history);
  assert.deepEqual(context, [{ apartmentId: 'east', tools: ['vacancy'] }]);
  assert.doesNotMatch(JSON.stringify(context), /客户原文|123|answer|input/);
  assert.deepEqual(history, snapshot);
  assert.deepEqual(queryTopics([]), []);
  assert.equal(queryTopics(Array(32).fill(history[0])).length, 5);
  assert.equal(followUp('再查一次', context, buildings).apartmentId, 'east');
});
test('追问切换楼栋、恢复组合和新会话，遇到同名或不可用楼栋不扩大范围', () => {
  const narrowed = { ...vacancy, apartmentId: 'east' };
  assert.deepEqual(followUp('其中东楼呢', [vacancy], buildings), {
    context: [{ tools: ['vacancy'] }],
    tool: 'vacancy',
    apartmentId: 'east',
  });
  assert.equal(followUp('那西楼呢', [narrowed], buildings).apartmentId, 'west');
  assert.equal(followUp('再查一次', [narrowed], buildings).apartmentId, 'east');
  assert.equal(
    followUp('全部公寓呢', [narrowed], buildings).apartmentId,
    undefined,
  );
  assert.equal(followUp('再查一次', [], buildings).tool, undefined);
  assert.ok(
    followUp('其中东楼呢', [vacancy], [...buildings, buildings[0]]).error,
  );
  assert.ok(followUp('北楼呢', [vacancy], buildings).error);
  assert.ok(followUp('再查一次', [narrowed], []).error);
  assert.equal(
    followUp('再查一次', Array(10).fill(narrowed), buildings).context.length,
    5,
  );
});
