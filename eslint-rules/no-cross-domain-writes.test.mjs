import test from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './no-cross-domain-writes.mjs';

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
  },
});

const checkoutFile = '/repo/apps/api/src/modules/checkouts/checkout.service.ts';
const roomImport = "import { Room } from '../apartments/entities/room.entity';";

test('允许本模块写入、跨模块读取和已登记的存量写入', () => {
  tester.run('no-cross-domain-writes', rule, {
    valid: [
      {
        filename: '/repo/apps/api/src/modules/apartments/rooms.service.ts',
        code: `${roomImport.replace('../apartments/', './')} async function write(manager) { await manager.getRepository(Room).update('r1', {}); }`,
      },
      {
        filename: checkoutFile,
        code: `${roomImport} async function read(manager) { return manager.getRepository(Room).find(); }`,
      },
      {
        filename: checkoutFile,
        options: [
          {
            allowFiles: ['apps/api/src/modules/checkouts/checkout.service.ts'],
          },
        ],
        code: `${roomImport} async function write(manager) { await manager.getRepository(Room).update('r1', {}); }`,
      },
    ],
    invalid: [],
  });
});

test('拦截直接、别名、查询构建器和注入 Repository 的跨模块写入', () => {
  tester.run('no-cross-domain-writes', rule, {
    valid: [],
    invalid: [
      {
        filename: checkoutFile,
        code: `${roomImport} async function write(manager) { await manager.getRepository(Room).update('r1', {}); }`,
        errors: [{ messageId: 'crossDomainWrite' }],
      },
      {
        filename: checkoutFile,
        code: `${roomImport} async function write(manager) { const rooms = manager.getRepository(Room); await rooms.save({}); }`,
        errors: [{ messageId: 'crossDomainWrite' }],
      },
      {
        filename: checkoutFile,
        code: `${roomImport} async function write(manager) { await manager.getRepository(Room).createQueryBuilder().update().set({}).execute(); }`,
        errors: [{ messageId: 'crossDomainWrite' }],
      },
      {
        filename: checkoutFile,
        code: `${roomImport} import { Repository } from 'typeorm'; class Checkout { constructor(private readonly rooms: Repository<Room>) {} async write() { await this.rooms.update('r1', {}); } }`,
        errors: [{ messageId: 'crossDomainWrite' }],
      },
    ],
  });
});
