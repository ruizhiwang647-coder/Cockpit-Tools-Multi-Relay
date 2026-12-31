import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInstance } from 'i18next';
import en from '../../locales/en.json';
import zh from '../../locales/zh-CN.json';
import { settingSearchHints, visibleSettingMatches } from './settingSearch';
import { loadHookModule } from '../../../tests/helpers/reactHookHarness';

test('search hints use translated labels from the group containing each moved preference', async () => {
  for (const [language, translation] of [['zh', zh], ['en', en]] as const) {
    const i18n = createInstance();
    await i18n.init({ lng: language, resources: { [language]: { translation } } });
    const hints = settingSearchHints(key => {
      assert.ok(i18n.exists(key), key);
      return i18n.t(key);
    }, language === 'zh');
    const { general, transfer } = translation.settings;
    assert.ok(hints.general.includes(general.sideNavLayout));
    assert.ok(hints.platforms.includes(general.codexAutomaticSessionRepair));
    assert.ok(hints.network.includes(general.webdavAllowedDomains));
    assert.ok(hints.data.includes(transfer.backup.directoryTitle));
    assert.ok(hints.data.includes(general.dataDir));
    assert.ok(hints.about.includes(general.updateReminder));
  }
});

test('settings search reads only visible labels and leaves hidden panels and field values alone', () => {
  const row = {
    getClientRects: () => [{}], matches: () => true, dataset: { searchLabel: 'sidebar' },
    querySelectorAll: () => [{ textContent: 'Codex' }],
    get textContent() { throw Error('read the whole settings row'); },
  };
  const hidden = {
    getClientRects: () => [],
    querySelectorAll: () => { throw Error('read a hidden panel'); },
  };
  const root = { querySelectorAll: () => [row, hidden] } as unknown as Element;
  assert.deepEqual(visibleSettingMatches(root, 'codex'), [row]);
  assert.deepEqual(visibleSettingMatches(root, 'sidebar'), [row]);
  assert.deepEqual(visibleSettingMatches(root, 'token'), []);
});

test('Enter jumps to one suggested group, preserves the query and Escape clears its highlight', async () => {
  const i18n = createInstance();
  await i18n.init({ lng: 'zh', resources: { zh: { translation: zh } } });
  const t = i18n.t.bind(i18n);
  let activeTab = 'general';
  let highlighted = false;
  let scrolls = 0;
  const row = {
    classList: { add() { highlighted = true; }, remove() { highlighted = false; } },
    scrollIntoView() { scrolls++; },
  };
  const input = { closest: () => ({ querySelector: () => ({}) }), focus() {} };
  const harness = loadHookModule(new URL('./FindSetting.tsx', import.meta.url), {
    'react-i18next': { useTranslation: () => ({ t, i18n }) },
    './settingSearch': {
      settingSearchHints,
      visibleSettingMatches: () => activeTab === 'data' ? [row] : [],
    },
  }, {
    window: new EventTarget(),
    MutationObserver: class { observe() {} disconnect() {} },
  });
  const tabs = [{ value: 'general', label: '通用' }, { value: 'data', label: '数据与隐私' }];
  harness.render(() => harness.exports.FindSetting({
    activeTab, tabs, onChangeTab: (tab: string) => { activeTab = tab; },
  }));
  const field = () => harness.flush().props.children[0].props.children[1].props;
  const press = (key: string) => field().onKeyDown({ key, nativeEvent: {}, preventDefault() {} });
  field().ref.current = input;
  field().onChange({ target: { value: '备份目录' } });
  press('Enter');
  assert.equal(activeTab, 'data');
  assert.equal(field().value, '备份目录');
  assert.equal(highlighted, true);
  assert.equal(scrolls, 1);
  press('Escape');
  assert.equal(field().value, '');
  assert.equal(highlighted, false);
  harness.unmount();
});
