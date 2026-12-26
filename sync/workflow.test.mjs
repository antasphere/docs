// What `.github/workflows/sync.yml` promises about who reads the tool repositories (PRDCT-7135):
// `npm test`. It reads the workflow file and nothing else; nothing is asked of GitHub.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';

const text = readFileSync(new URL('../.github/workflows/sync.yml', import.meta.url), 'utf8');
const workflow = parse(text);
const steps = workflow.jobs.sync.steps;
const named = (name) => steps.filter((step) => step.name === name);
const checkoutOf = (repository) => steps.filter((step) => step.with?.repository === repository);
const tools = parse(readFileSync(new URL('./tools.yml', import.meta.url), 'utf8'));

/** GitHub's `a && b || c` and `a || b`, for the three expressions this file uses, over invented values. */
function tokenOf(expression, switchedOn) {
  const values = {
    'steps.reader.outputs.token': switchedOn ? 'reader' : '',
    'steps.app.outputs.token': switchedOn ? '' : 'old',
    'github.token': 'own',
    "vars.DOCS_READER_APP_ID != ''": switchedOn
  };
  const inner = /^\$\{\{ (.*) \}\}$/.exec(expression)?.[1];
  assert.ok(inner, expression);
  const and = inner.split(' || ').map((part) => part.split(' && '));
  for (const terms of and) {
    let value = true;
    for (const term of terms) {
      assert.ok(term in values, `a term this test does not know: ${term}`);
      value = value && values[term];
    }
    if (value) return value;
  }
  return '';
}

test('the old step is the one it was, and runs only while the switch is empty', () => {
  const [old, ...more] = named('Mint tool-repo token');
  assert.deepEqual(more, []);
  assert.deepEqual(old, {
    name: 'Mint tool-repo token',
    if: "vars.DOCS_READER_APP_ID == ''",
    id: 'app',
    uses: 'actions/create-github-app-token@v1',
    with: {
      'app-id': '${{ secrets.DOCS_SYNC_APP_ID }}',
      'private-key': '${{ secrets.DOCS_SYNC_APP_KEY }}',
      owner: 'antasphere',
      repositories: 'hub,slideless,hackathon'
    }
  });
});

test('the reader runs only when the switch is set, and is asked for the private repositories alone', () => {
  const [reader, ...more] = named("Mint the reader's token");
  assert.deepEqual(more, []);
  assert.deepEqual(reader, {
    name: "Mint the reader's token",
    if: "vars.DOCS_READER_APP_ID != ''",
    id: 'reader',
    uses: 'actions/create-github-app-token@v1',
    with: {
      'app-id': '${{ vars.DOCS_READER_APP_ID }}',
      'private-key': '${{ secrets.DOCS_READER_APP_KEY }}',
      owner: 'antasphere',
      repositories: 'hub,hackathon'
    }
  });
});

test('each tool repository is read with the old token while the switch is empty', () => {
  for (const repository of ['antasphere/hub', 'antasphere/slideless', 'antasphere/hackathon']) {
    const [checkout, ...more] = checkoutOf(repository);
    assert.deepEqual(more, [], repository);
    assert.equal(tokenOf(checkout.with.token, false), 'old', repository);
    assert.equal(checkout.with.ref, 'prod');
  }
});

test('with the switch set, the private ones are read by the reader and Slideless by the run itself', () => {
  assert.equal(tokenOf(checkoutOf('antasphere/hub')[0].with.token, true), 'reader');
  assert.equal(tokenOf(checkoutOf('antasphere/hackathon')[0].with.token, true), 'reader');
  assert.equal(tokenOf(checkoutOf('antasphere/slideless')[0].with.token, true), 'own');
});

test('every tool of the manifest has its checkout, and no key but the two Apps is read', () => {
  const read = steps.map((step) => step.with?.repository).filter(Boolean).sort();
  assert.deepEqual(read, tools.tools.map((tool) => tool.repo).sort(), 'one checkout per tool of sync/tools.yml');
  const secrets = [...text.matchAll(/secrets\.([A-Z_]+)/g)].map((found) => found[1]);
  assert.deepEqual([...new Set(secrets)].sort(), ['DOCS_READER_APP_KEY', 'DOCS_SYNC_APP_ID', 'DOCS_SYNC_APP_KEY']);
  // The first checkout, of this repository, takes no token: the push at the end is the run's own.
  assert.equal(steps[0].uses, 'actions/checkout@v4');
  assert.equal(steps[0].with.token, undefined);
  assert.deepEqual(workflow.permissions, { contents: 'write' });
});

test('no App token reaches anything but the checkout of a tool: the push is the run\'s own', () => {
  const toolCheckouts = new Set(tools.tools.flatMap((tool) => checkoutOf(tool.repo)));
  const mints = new Set([...named('Mint tool-repo token'), ...named("Mint the reader's token")]);
  for (const step of steps) {
    const whole = JSON.stringify(step);
    if (toolCheckouts.has(step)) {
      // The token is the checkout's `with.token` and nothing else of the step.
      const { token, ...rest } = step.with;
      assert.match(token, /steps\.(app|reader)\.outputs\.token/);
      assert.doesNotMatch(JSON.stringify({ ...step, with: rest }), /outputs\.token|secrets\./, whole);
    } else if (!mints.has(step)) {
      assert.doesNotMatch(whole, /steps\.(app|reader)\.outputs|secrets\.|github\.token/, whole);
    }
  }
  const [push, ...more] = named('Commit and push');
  assert.deepEqual(more, []);
  assert.deepEqual(Object.keys(push).sort(), ['name', 'run']);
  const pushes = push.run.split('\n').filter((line) => /\bgit push\b/.test(line));
  assert.deepEqual(
    pushes.map((line) => line.trim()),
    ['git push origin prod']
  );
  assert.doesNotMatch(push.run, /https?:|x-access-token|\$\{\{/);
  // Outside its comments, the file names an App's token on the three checkouts and nowhere else.
  const code = text
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');
  assert.equal(code.split('outputs.token').length - 1, 5);
});

test('it runs every 15 minutes off the hour, by hand, and when a tool still wakes it', () => {
  assert.deepEqual(workflow.on.schedule, [{ cron: '7,22,37,52 * * * *' }]);
  assert.ok('workflow_dispatch' in workflow.on);
  assert.deepEqual(workflow.on.repository_dispatch, { types: ['tool-release'] });
});
