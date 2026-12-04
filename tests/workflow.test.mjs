import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from 'yaml';
import { readText } from '../scripts/io.mjs';

test('Docs workflow keeps build independent of upload and credentials', async () => {
  const workflow = parse(await readText('.github/workflows/docs.yml'));
  assert.deepEqual(workflow.on, { pull_request: null, push: { branches: ['main'] } });
  const { build, deploy } = workflow.jobs;
  const expectedBuild = [
    'npm ci', 'npm test', 'npm run build',
    './node_modules/.bin/playwright install --with-deps chromium', 'npm run e2e',
  ];
  assert.deepEqual(build.steps.map(step => step.run).filter(run => run && !run.startsWith('test "$(')), expectedBuild);
  assert(!JSON.stringify(build).includes('secrets.'));
  assert.equal(build.environment, undefined);
  assert.equal(deploy.needs, 'build');
  assert.equal(deploy.if, "github.event_name == 'push' && github.ref == 'refs/heads/main' && vars.CLOUDFLARE_PAGES_UPLOAD_ENABLED == 'true'");
  assert.equal(deploy.environment, 'cloudflare-pages');
  assert.deepEqual(deploy.concurrency, { group: 'docs-deploy', 'cancel-in-progress': false });
  assert.equal(deploy.env, undefined);
  const upload = build.steps.find(step => step.uses?.startsWith('actions/upload-artifact@'));
  assert.deepEqual(upload.with, { name: 'dist', path: 'dist/', 'if-no-files-found': 'error', 'retention-days': 5 });
  const download = deploy.steps.find(step => step.uses?.startsWith('actions/download-artifact@'));
  assert.deepEqual(download.with, { name: upload.with.name, path: 'dist/' });
  assert(deploy.steps.findIndex(step => step.run === 'npm ci --ignore-scripts') < deploy.steps.indexOf(download));
  const publish = deploy.steps.at(-1);
  assert.equal(publish.run,
    './node_modules/.bin/wrangler pages deploy dist --project-name=thresho-docs --branch=main --commit-hash="$GITHUB_SHA"');
  assert.deepEqual(publish.env, {
    WRANGLER_SEND_METRICS: 'false',
    CLOUDFLARE_API_TOKEN: '$' + '{{ secrets.CLOUDFLARE_API_TOKEN }}',
    CLOUDFLARE_ACCOUNT_ID: '$' + '{{ secrets.CLOUDFLARE_ACCOUNT_ID }}',
  });
  assert(!JSON.stringify(deploy.steps.slice(0, -1)).includes('secrets.'));
});

test('all workflows pin runtime, npm and action revisions and use read-only checkout', async () => {
  const docs = parse(await readText('.github/workflows/docs.yml'));
  const freshness = parse(await readText('.github/workflows/sdk-current.yml'));
  assert.deepEqual(freshness.on, { schedule: [{ cron: '17 6 * * *' }], workflow_dispatch: null });
  const freshnessJob = freshness.jobs['sdk-current'];
  assert.equal(freshnessJob.steps.at(-1).run, 'node scripts/sdk-current.mjs');
  assert(!JSON.stringify(freshnessJob).includes('secrets.'));
  for (const job of [...Object.values(docs.jobs), freshnessJob]) {
    assert.equal(job['runs-on'], 'ubuntu-24.04');
    assert.deepEqual(job.permissions, { contents: 'read' });
    assert.equal(job.steps.find(step => step.uses?.startsWith('actions/checkout@')).with['persist-credentials'], false);
    assert.equal(job.steps.find(step => step.uses?.startsWith('actions/setup-node@')).with['node-version-file'], '.nvmrc');
    assert.equal(job.steps.find(step => step.name === 'Verify toolchain').run,
      'test "$(node --version)" = "v24.21.0"\ntest "$(npm --version)" = "11.19.0"\n');
    for (const step of job.steps.filter(step => step.uses)) assert.match(step.uses, /@[0-9a-f]{40}$/);
  }
});
