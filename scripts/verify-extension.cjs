// Offline release checks. No browser, account, network or persistent storage access.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const plain = value => JSON.parse(JSON.stringify(value));
let count = 0;
function check(name, run) { run(); count++; console.log('PASS ' + name); }
const manifest = json('extension/manifest.json');

check('four extension scripts parse', () => {
  for (const file of ['background.js', 'content-script.js', 'panel.js', 'export.js']) {
    new vm.Script(read('extension/' + file), { filename: file });
  }
});
check('version metadata matches manifest', () => {
  for (const version of [json('package.json').version, json('package-lock.json').version, json('package-lock.json').packages[''].version]) {
    assert.equal(version, manifest.version);
  }
  assert(read('extension/panel.html').includes('v' + manifest.version));
});
check('manifest resources and subframe header rules', () => {
  const assets = [manifest.background.service_worker, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon), ...manifest.content_scripts.flatMap(x => x.js), ...manifest.declarative_net_request.rule_resources.map(x => x.path)];
  for (const asset of assets) assert(fs.existsSync(path.join(root, 'extension', asset)), asset);
  const rules = json('extension/rules/frame-rules.json');
  assert.equal(new Set(rules.map(x => x.id)).size, rules.length);
  for (const rule of rules) {
    assert.deepEqual(rule.condition.resourceTypes, ['sub_frame']);
    assert.equal(rule.action.type, 'modifyHeaders');
  }
  assert.deepEqual(manifest.permissions, ['declarativeNetRequest', 'storage']);
});
check('HTML local assets exist', () => {
  for (const file of ['panel.html', 'export.html']) {
    for (const match of read('extension/' + file).matchAll(/(?:src|href)="([^"#]+)"/g)) {
      if (!/^(https?:|data:)/.test(match[1])) assert(fs.existsSync(path.join(root, 'extension', match[1])), match[1]);
    }
  }
});

// Expose functions only in the in-memory copy; installed extension stays untouched.
function loadPage(file, context, exposure, hasInit = true) {
  const ending = hasInit ? /  init\(\);\s*\}\)\(\);\s*$/ : /\}\)\(\);\s*$/;
  const source = read(file);
  assert(ending.test(source), 'Expected script ending in ' + file);
  vm.runInNewContext(source.replace(ending, 'globalThis.testApi = ' + exposure + ';})();'), context);
  return context.testApi;
}
const documentMock = { querySelectorAll: () => [] };
const topWindow = {};
const content = loadPage('extension/content-script.js', {
  console, document: documentMock, chrome: { runtime: { id: 'unit-test' } },
  window: {
    self: {}, top: topWindow, parent: topWindow,
    location: { hostname: 'example.invalid', ancestorOrigins: ['chrome-extension://unit-test'] },
    innerWidth: 1000, innerHeight: 800,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    addEventListener() {}
  },
  setTimeout, clearTimeout
}, '{parseHtmlTable, compactWhitespace, extractConversation, insertTextIntoInput}', false);

check('HTML table preserves rows and columns, removes cell whitespace', () => {
  const table = {};
  const row = (cells, header = false) => ({ children: cells.map(text => ({ tagName: header ? 'TH' : 'TD', innerText: text })), parentElement: { tagName: header ? 'THEAD' : 'TBODY' }, closest: () => table });
  table.querySelectorAll = () => [row(['Metric', 'Why', 'Score'], true), row([' Compute\n\n use ', 'Efficiency', '10']), row(['Network', 'Communication', '9'])];
  assert.deepEqual(plain(content.parseHtmlTable(table)), { type: 'table', headers: ['Metric', 'Why', 'Score'], rows: [['Compute use', 'Efficiency', '10'], ['Network', 'Communication', '9']] });
  assert.equal(content.compactWhitespace('a\n\n\n\n b'), 'a\n\nb');
});
const selectors = {
  chatgpt: ['[data-message-author-role="user"]', '[data-message-author-role="assistant"]'],
  gemini: ['user-query', 'model-response'],
  doubao: ['[data-testid="send_message"]', '[data-testid="receive_message"]'],
  deepseek: ['div._9663006', 'div._4f9bf79']
};
for (const [provider, [userSelector, assistantSelector]] of Object.entries(selectors)) {
  check(provider + ' last/full extraction on simulated DOM', () => {
    const message = (role, text) => ({ innerText: text, offsetWidth: 100, querySelector: () => null, closest: () => null, contains: () => false, matches: selector => selector === (role === 'user' ? userSelector : assistantSelector) });
    const nodes = [message('user', 'Question number one'), message('assistant', 'First answer for the sample question'), message('user', 'Question number two'), message('assistant', 'Final answer for the sample question')];
    documentMock.querySelectorAll = selector => selector === userSelector + ', ' + assistantSelector ? nodes : selector === assistantSelector || (provider === 'deepseek' && selector === '.ds-markdown') ? [nodes[1], nodes[3]] : [];
    assert.equal(content.extractConversation(provider, false), 'Final answer for the sample question');
    const full = content.extractConversation(provider, true);
    for (const node of nodes) assert(full.includes(node.innerText), provider);
  });
}
check('draft protection, NOINPUT and draft-only insertion', () => {
  let commands = 0;
  const editor = { tagName: 'TEXTAREA', value: 'Existing draft', offsetWidth: 100, focus() {} };
  documentMock.querySelectorAll = selector => selector === 'textarea' ? [editor] : [];
  documentMock.execCommand = (command, unused, text) => { assert.equal(command, 'insertText'); commands++; editor.value = text; return true; };
  assert.equal(content.insertTextIntoInput('deepseek', 'Test answer', false), 'DRAFT');
  assert.equal(editor.value, 'Existing draft');
  assert.equal(commands, 0);
  editor.value = '';
  assert.equal(content.insertTextIntoInput('deepseek', 'Test answer', false), 'OK');
  assert.equal(commands, 1);
  assert(editor.value.endsWith('Test answer'));
  documentMock.querySelectorAll = () => [];
  assert.equal(content.insertTextIntoInput('deepseek', 'Test answer', false), 'NOINPUT');
});

const panel = loadPage('extension/panel.js', { window: { addEventListener() {} }, console }, '{buildRoundtableExport}');
check('four-provider export keeps platforms and uses available times', () => {
  const streams = Object.keys(selectors).map((platform, i) => ({ platform, side: i % 2 ? 'right' : 'left', url: 'https://example.invalid/' + i, title: 'Test', messages: [{ role: 'assistant', text: 'Distinct sample ' + i, timestamp: 400 - i * 100 }] }));
  const output = panel.buildRoundtableExport(streams);
  assert.equal(output.items.length, 4);
  assert.equal(output.models.length, 4);
  assert.deepEqual(plain(output.items.map(item => item.timestamp)), [100, 200, 300, 400]);
  assert.equal(output.items[0].platform, 'deepseek');
});
check('relay folding keeps response and source reference', () => {
  const text = 'A sufficiently long sample response about a harmless fictional penguin and warm cocoa.';
  const output = panel.buildRoundtableExport([
    { platform: 'gemini', url: 'https://example.invalid/a', messages: [{ role: 'assistant', text }] },
    { platform: 'chatgpt', url: 'https://example.invalid/b', messages: [{ role: 'user', text }, { role: 'assistant', text: 'A different continuation response.' }] }
  ]);
  assert.equal(output.items.length, 2);
  assert.equal(output.items[1].replyTo.platform, 'gemini');
});
const preview = loadPage('extension/export.js', { console }, '{getItemBlocks,getExportableItems,formatBlockText,setState(d,f,c){draft=d;activeFilter=f;compactMode=c;}}');
check('preview whitespace, table blocks and platform export filtering', () => {
  preview.setState(null, 'all', true);
  assert.equal(preview.formatBlockText('a\n\n\nb'), 'a\nb');
  const block = { type: 'table', headers: ['A', 'B'], rows: [['one', 'two']] };
  const draft = { items: [{ id: '1', role: 'assistant', platform: 'gemini', included: true, blocks: [block] }, { id: '2', role: 'user', platform: 'chatgpt', included: true }, { id: '3', role: 'assistant', platform: 'chatgpt', included: true }, { id: '4', role: 'assistant', platform: 'chatgpt', included: false }] };
  preview.setState(draft, 'all', true);
  assert.equal(preview.getExportableItems().length, 3);
  assert.deepEqual(plain(preview.getItemBlocks(draft.items[0])), [block]);
  preview.setState(draft, 'chatgpt', false);
  const filtered = preview.getExportableItems();
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, '3');
  assert.equal(filtered[0].liveIndex, 3);
  assert.equal(preview.formatBlockText('a\n\n\nb'), 'a\n\nb');
});
console.log('TOTAL ' + count + ' checks passed; simulated only, no external website operations.');
