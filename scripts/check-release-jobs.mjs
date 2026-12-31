import { readFileSync } from 'node:fs';
import { plan } from './ci-scope.mjs';

/** 离线核对候选提交的 Actions jobs 清单，允许同一提交的多轮补测。 */
export function reviewJobs(sha, reports) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('需要完整提交号');
  const scope = plan('workflow_dispatch');
  const expected = [
    'plan',
    'static',
    'web',
    'verify',
    ...scope.postgres.map((x) => 'postgres (' + x + ')'),
    ...scope.images.map((x) => 'test-images (' + x + ')'),
  ];
  const evidence = new Map();
  const ignored = [];
  const requireSteps = new Map([
    ['static', ['pnpm check']],
    ['postgres (special)', ['pnpm test:workspace-scale']],
    [
      'postgres (integration)',
      ['bash scripts/test-apartment-restore.sh', 'pnpm test:recognition'],
    ],
  ]);
  let repository;
  for (const { jobs } of reports) {
    for (const job of jobs) {
      const { name, conclusion, head_sha, html_url, steps = [] } = job;
      const match =
        /^https:\/\/github\.com\/([^/]+\/[^/]+)\/actions\/runs\/\d+\/job\/\d+$/.exec(
          html_url,
        );
      if (!match || head_sha !== sha)
        throw Error('日志链接无效或非候选提交 ' + name);
      repository ??= match[1];
      if (repository !== match[1]) throw Error('不能混合不同仓库的证据');
      if (!expected.includes(name)) throw Error('未知任务 ' + name);
      if (conclusion !== 'success') {
        ignored.push({ name, conclusion, html_url });
        continue;
      }
      evidence.set(name, html_url);
      for (const command of requireSteps.get(name) ?? []) {
        if (
          steps.some(
            (s) => s.name === 'Run ' + command && s.conclusion === 'success',
          )
        )
          evidence.set(command, html_url);
        else
          ignored.push({
            name: command,
            conclusion: 'missing or skipped',
            html_url,
          });
      }
    }
  }
  const missing = [...expected, ...[...requireSteps.values()].flat()].filter(
    (x) => !evidence.has(x),
  );
  return { sha, missing, ignored, evidence: Object.fromEntries(evidence) };
}
if (process.argv[1] === import.meta.filename) {
  const [sha, ...files] = process.argv.slice(2);
  const report = reviewJobs(
    sha,
    files.map((path) => JSON.parse(readFileSync(path, 'utf8'))),
  );
  console.log(JSON.stringify(report, null, 2));
  if (report.missing.length) process.exitCode = 1;
}
