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

check('six extension scripts parse', () => {
  for (const file of ['i18n.js', 'theme.js', 'background.js', 'content-script.js', 'panel.js', 'export.js']) {
    new vm.Script(read('extension/' + file), { filename: file });
  }
});

check('version metadata matches manifest', () => {
  for (const version of [json('package.json').version, json('package-lock.json').version, json('package-lock.json').packages[''].version]) {
    assert.equal(version, manifest.version);
  }
  assert(read('extension/panel.html').includes('v' + manifest.version));
});

check('manifest locales, resources and subframe header rules', () => {
  assert.equal(manifest.default_locale, 'en');
  const localeIds = ['en', 'zh_CN', 'zh_TW'];
  const locales = Object.fromEntries(localeIds.map(id => [id, json(`extension/_locales/${id}/messages.json`)]));
  const manifestText = read('extension/manifest.json');
  const msgKeys = new Set(Array.from(manifestText.matchAll(/__MSG_([A-Za-z0-9_]+)__/g), m => m[1]));
  assert(msgKeys.size >= 4, 'manifest should use __MSG_*__ placeholders');
  for (const key of msgKeys) {
    for (const id of localeIds) {
      assert(locales[id][key] && locales[id][key].message, `Missing ${key} in _locales/${id}`);
    }
  }
  const assets = [manifest.background.service_worker, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon), ...manifest.content_scripts.flatMap(x => x.js), 'rules/frame-rules.json'];
  for (const asset of assets) assert(fs.existsSync(path.join(root, 'extension', asset)), asset);
  assert.equal(manifest.declarative_net_request, undefined);
  const worker = read('extension/background.js');
  assert(worker.includes('rule.condition.tabIds = [tabId]') && worker.includes('initiatorDomains = [chrome.runtime.id]'));
  const rules = json('extension/rules/frame-rules.json');
  assert.equal(new Set(rules.map(x => x.id)).size, rules.length);
  for (const rule of rules) {
    assert.deepEqual(rule.condition.resourceTypes, ['sub_frame']);
    assert.equal(rule.action.type, 'modifyHeaders');
    assert(!new RegExp(rule.condition.regexFilter).test('https://other.chatgpt.com/'));
    for (const { header } of rule.action.responseHeaders) {
      assert(['X-Frame-Options', 'Content-Security-Policy'].includes(header));
      if (header === 'Content-Security-Policy') assert(rule.condition.responseHeaders[0].values.includes('*frame-ancestors*'));
    }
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

// Load i18n module in memory
const i18nContext = { console };
vm.runInNewContext(read('extension/i18n.js'), i18nContext);
const i18n = i18nContext.AiPingPongI18n;

check('i18n defaults to English for all non-Chinese systems and matches ZH/EN dictionaries', () => {
  for (const zhLocale of ['zh', 'zh-CN', 'zh-TW', 'zh-HK', 'zh_SG', 'ZH-cn']) {
    assert.equal(i18n.resolveLang('auto', zhLocale), 'zh', zhLocale);
  }
  for (const nonZh of ['en', 'en-US', 'en-GB', 'ja', 'ko', 'fr-FR', 'de', 'es', '']) {
    assert.equal(i18n.resolveLang('auto', nonZh), 'en', nonZh);
  }
  assert.equal(i18n.resolveLang('en', 'zh-CN'), 'en');
  assert.equal(i18n.resolveLang('zh', 'en-US'), 'zh');
  assert.equal(i18n.getPlatformLabel('doubao', 'zh'), '豆包');
  assert.equal(i18n.getPlatformLabel('doubao', 'en'), 'Doubao');
  const zhKeys = Object.keys(i18n.MESSAGES.zh).sort();
  const enKeys = Object.keys(i18n.MESSAGES.en).sort();
  assert.deepEqual(zhKeys, enKeys);
});

check('bilingual branding, style names and toolbar icon sizes', () => {
  for (const [locale, lang, words] of [
    ['en', 'en', ['AI Ping Pong', 'Porcelain', 'Nightfall', 'Ink & Paper']],
    ['zh_CN', 'zh', ['AI 乒乓球', '轻瓷', '夜航', '纸墨']]
  ]) {
    const brand = json('extension/_locales/' + locale + '/messages.json').extName.message;
    assert.equal(brand, words[0]);
    assert.deepEqual(['appName', 'porcelain', 'nightfall', 'ink'].map(k => i18n.t(lang, k)), words);
    assert(i18n.t(lang, 'sheetFooter').includes(brand));
  }
  for (const [size, file] of Object.entries(manifest.action.default_icon)) {
    const icon = fs.readFileSync(path.join(root, 'extension', file));
    assert.equal(icon.readUInt32BE(16), Number(size));
    assert.equal(icon.readUInt32BE(20), Number(size));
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
  check(provider + ' last/full extraction in EN and ZH on simulated DOM', () => {
    const message = (role, text) => ({ innerText: text, offsetWidth: 100, querySelector: () => null, closest: () => null, contains: () => false, matches: selector => selector === (role === 'user' ? userSelector : assistantSelector) });
    const nodes = [message('user', 'Question number one'), message('assistant', 'First answer for the sample question'), message('user', 'Question number two'), message('assistant', 'Final answer for the sample question')];
    documentMock.querySelectorAll = selector => selector === userSelector + ', ' + assistantSelector ? nodes : selector === assistantSelector || (provider === 'deepseek' && selector === '.ds-markdown') ? [nodes[1], nodes[3]] : [];
    assert.equal(content.extractConversation(provider, false, 'en'), 'Final answer for the sample question');
    const fullEn = content.extractConversation(provider, true, 'en');
    assert(fullEn.includes('User:\nQuestion number one'), provider + ' en user prefix');
    assert(fullEn.includes('Assistant:\nFinal answer for the sample question'), provider + ' en assistant prefix');
    const fullZh = content.extractConversation(provider, true, 'zh');
    assert(fullZh.includes('用户：\nQuestion number one'), provider + ' zh user prefix');
    assert(fullZh.includes('AI：\nFinal answer for the sample question'), provider + ' zh assistant prefix');
  });
}

check('draft protection, NOINPUT and bilingual EN/ZH relay prompts', () => {
  let commands = 0;
  const editor = { tagName: 'TEXTAREA', value: 'Existing draft', offsetWidth: 100, focus() {} };
  documentMock.querySelectorAll = selector => selector === 'textarea' ? [editor] : [];
  documentMock.execCommand = (command, unused, text) => { assert.equal(command, 'insertText'); commands++; editor.value = text; return true; };
  assert.equal(content.insertTextIntoInput('deepseek', 'Test answer', false, 'en'), 'DRAFT');
  assert.equal(editor.value, 'Existing draft');
  assert.equal(commands, 0);

  editor.value = '';
  assert.equal(content.insertTextIntoInput('deepseek', 'Test answer', false, 'en'), 'OK');
  assert(editor.value.startsWith('Please continue the discussion based only on the latest reply below'));
  assert(editor.value.endsWith('Test answer'));

  editor.value = '';
  assert.equal(content.insertTextIntoInput('deepseek', 'Transcript body', true, 'en'), 'OK');
  assert(editor.value.includes('---TRANSCRIPT---'));

  editor.value = '';
  assert.equal(content.insertTextIntoInput('deepseek', '测试回答', false, 'zh'), 'OK');
  assert(editor.value.startsWith('请只针对以下这条最近的回答继续讨论'));

  editor.value = '';
  assert.equal(content.insertTextIntoInput('deepseek', '对话内容', true, 'zh'), 'OK');
  assert(editor.value.includes('---对话记录---'));

  documentMock.querySelectorAll = () => [];
  assert.equal(content.insertTextIntoInput('deepseek', 'Test answer', false, 'en'), 'NOINPUT');
});

const panel = loadPage('extension/panel.js', { window: { addEventListener() {} }, AiPingPongI18n: i18n, console }, '{buildRoundtableExport, stripRelayPrefixes}');

check('four-provider export keeps platforms and uses available times', () => {
  const streams = Object.keys(selectors).map((platform, i) => ({ platform, side: i % 2 ? 'right' : 'left', url: 'https://example.invalid/' + i, title: 'Test', messages: [{ role: 'assistant', text: 'Distinct sample ' + i, timestamp: 400 - i * 100 }] }));
  const output = panel.buildRoundtableExport(streams);
  assert.equal(output.items.length, 4);
  assert.equal(output.models.length, 4);
  assert.deepEqual(plain(output.items.map(item => item.timestamp)), [100, 200, 300, 400]);
  assert.equal(output.items[0].platform, 'deepseek');
});

check('relay folding strips both EN and ZH single/full prefixes', () => {
  const text = 'A sufficiently long sample response about a harmless fictional penguin and warm cocoa.';
  const enSingle = 'Please continue the discussion based only on the latest reply below, without pulling in earlier context:\n\n' + text;
  const zhFull = '以下是另一位 AI 助手与用户的对话记录（保留较新部分），请在此基础上继续讨论或补充你的观点，无需从头解释：\n\n---对话记录---\n' + text;
  const enFull = 'Below is a conversation transcript between a user and another AI assistant (most recent part). Please continue the discussion or add your perspective from here without starting over:\n\n---TRANSCRIPT---\n' + text;

  for (const forwarded of [enSingle, zhFull, enFull]) {
    const stripped = panel.stripRelayPrefixes(forwarded);
    assert.equal(stripped.hadRelayPrefix, true);
    assert.equal(stripped.body, text);
    const output = panel.buildRoundtableExport([
      { platform: 'gemini', url: 'https://example.invalid/a', messages: [{ role: 'assistant', text }] },
      { platform: 'chatgpt', url: 'https://example.invalid/b', messages: [{ role: 'user', text: forwarded }, { role: 'assistant', text: 'A different continuation response.' }] }
    ]);
    assert.equal(output.items.length, 2);
    assert.equal(output.items[1].replyTo.platform, 'gemini');
  }
});

const preview = loadPage('extension/export.js', { AiPingPongI18n: i18n, console }, '{getItemBlocks,getExportableItems,formatBlockText,wrapLines,setState(d,f,c){draft=d;activeFilter=f;compactMode=c;}}');

check('preview whitespace, table blocks, platform export filtering and English word wrapping', () => {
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

  const fakeCtx = { measureText: (s) => ({ width: s.length * 10 }) };
  const wrapped = preview.wrapLines(fakeCtx, 'Multi-AI Roundtable discussion works smoothly', 190);
  assert.deepEqual(plain(wrapped), ['Multi-AI Roundtable', 'discussion works', 'smoothly']);
  const wrappedUrl = preview.wrapLines(fakeCtx, 'https://example.com/verylongpath', 120);
  assert(wrappedUrl.every(line => line.length <= 12));
});

check('do not fold unmarked answers, preserve both sides of single and full follow-ups', () => {
  const answer = 'Measure twice and keep the temperature below boiling.';
  const records = [
    {role: 'user', text: 'How hot?'},
    {role: 'assistant', text: answer}
  ];
  const single = 'Please continue the discussion based only on the latest reply below, without pulling in earlier context:\n\n';
  const full = '以下是另一位 AI 助手与用户的对话记录（保留较新部分），请在此基础上继续讨论或补充你的观点，无需从头解释：\n\n---对话记录---\n用户：\nHow hot?\n\nAI：\n';
  for (const prefix of [single, full, '']) {
    const merged = panel.buildRoundtableExport([
      {platform: 'gemini', messages: records},
      {platform: 'deepseek', messages: [{role: 'user', text: '补充\n' + prefix + answer + '\n？'}, {role: 'assistant', text: 'OK'}]}
    ]);
    const question = merged.items.find(x => x.platform === 'deepseek' && x.role === 'user');
    assert.equal(question.text, prefix ? '补充\n\n？' : '补充\n' + answer + '\n？');
    assert.equal(Boolean(question.replyTo), Boolean(prefix));
  }
});

check('different replies at the same platform URL are not duplicates', () => {
  const streams = ['A','B','A'].map(text => ({ platform: 'chatgpt', url: 'https://chatgpt.com/c/test',
    messages: [{role: 'user', text: 'Common first question'}, {role: 'assistant', text}] }));
  const items = panel.buildRoundtableExport(streams).items;
  assert.deepEqual(plain(items.filter(i => i.role === 'assistant').map(i => i.text)), ['A','B']);
});

check('excluded sources do not leak through snippets and code retains indentation', () => {
  const blocks = [{ type: 'code', text: 'if ready:\n    demo()\n\n' }];
  const source = { id:'one', included:false, role:'assistant', platform:'chatgpt' };
  const reply = { id:'two', included:true, role:'assistant', platform:'gemini', blocks,
    replyTo:{targetId:'one',snippet:'excluded secret'} };
  preview.setState({items:[source,reply]}, 'all', true);
  assert.equal(preview.getExportableItems()[0].replyTo, null);
  source.included = true;
  preview.setState({items:[source,reply]}, 'gemini', true);
  assert.equal(preview.getExportableItems()[0].replyTo, null);
  assert.deepEqual(plain(preview.getItemBlocks(reply)), blocks);
});

console.log('TOTAL ' + count + ' checks passed; simulated only, no external website operations.');
