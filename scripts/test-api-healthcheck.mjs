import assert from 'node:assert/strict';
import { execFileSync, execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { promisify } from 'node:util';

const config = JSON.parse(
  execFileSync(
    'docker',
    ['compose', '-f', 'docker-compose.yml', 'config', '--format', 'json'],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        API_IMAGE: 'test-api',
        WEB_IMAGE: 'test-web',
        DB_PASSWORD: 'test',
        JWT_SECRET: 'test',
        SETUP_TOKEN: 'test',
      },
    },
  ),
);
const { api, web } = config.services;
assert.equal(web.depends_on.api.condition, 'service_healthy');
const [mode, command, flag, probe] = api.healthcheck.test;
assert.deepEqual([mode, command, flag], ['CMD', 'node', '-e']);
const origin = 'http://127.0.0.1:' + api.environment.API_PORT;
assert.ok(probe.includes(origin + '/api/health/ready'));

let status = 200;
const server = createServer((req, res) => {
  res.writeHead(req.url === '/api/health/ready' ? status : 404).end();
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const localProbe = probe.replace(
  origin,
  'http://127.0.0.1:' + server.address().port,
);
const run = () =>
  promisify(execFile)(command, [flag, localProbe], { timeout: 5000 });
try {
  await run();
  status = 503;
  await assert.rejects(run(), { code: 1 });
} finally {
  await new Promise((resolve) => server.close(resolve));
}
await assert.rejects(run(), { code: 1 });
