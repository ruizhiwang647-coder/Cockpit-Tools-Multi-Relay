import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRelayRelease, readRelayRelease, relayReleaseChanges } from '../src/utils/multiRelayRelease';

test('release comparison is numeric and preserves the exact GitHub tag', () => {
  assert.deepEqual(compareRelayRelease('v1.10.0', '1.9.99'), {
    tag: 'v1.10.0', version: '1.10.0', state: 'available',
  });
  assert.equal(compareRelayRelease('2.0.0', '1.10.42').state, 'available');
  assert.equal(compareRelayRelease('1.5.19', '1.5.18').state, 'available');
});
test('an unpublished local build never prompts for a downgrade', () => {
  assert.equal(compareRelayRelease('v1.5.13', '1.5.18').state, 'ahead');
  assert.equal(compareRelayRelease('1.5.18', 'v1.5.18').state, 'current');
});
test('invalid, preview and path-like tags cannot become update links', () => {
  for (const tag of ['v2.0.0-rc.1','v1.0','2.0.0/../../','v9.0.0?x','https://example.org','v01.2.3','1.2.3\n']) {
    assert.throws(() => compareRelayRelease(tag, '1.5.18'));
  }
});

test('missing notes still permit an update but an invalid tag never does', () => {
  const release = readRelayRelease({ tag: 'v1.6.0', body: null }, '1.5.19');
  assert.equal(release.state, 'available');
  assert.equal(release.body, '');
  assert.deepEqual(relayReleaseChanges(release.body, 'zh-CN'), []);
  assert.throws(() => readRelayRelease({ tag: 'v1.6.0/../bad', body: 'New feature' }, '1.5.19'));
});

test('the relay GitHub template shows changes without downloads, test notes or credits', () => {
  const body = [
    '## 下载与安装', '- [Windows](https://example.org/app.exe)', '## 本次更新', '',
    '- **一键切换**：选择密钥后显示对应模型。', '- 修复 `Codex` 启动问题。', '  保留当前选择。',
    '', '本版通过了测试。', '## 致谢与免责声明', '- 感谢贡献者。',
  ].join('\r\n');
  assert.deepEqual(relayReleaseChanges(body, 'zh-CN'), [
    '一键切换：选择密钥后显示对应模型。', '修复 Codex 启动问题。 保留当前选择。',
  ]);
});

test('the legacy release template ends the summary before files and scan results', () => {
  const notes = [
    '### 更新摘要', '- 新增模型切换', '- 修复窗口闪烁',
    '### 下载', '- Windows', '### 安全扫描（可选）', '- 扫描结果', '### 已知问题', '- 暂无',
  ].join('\n');
  assert.deepEqual(relayReleaseChanges(notes, 'zh-CN'), ['新增模型切换', '修复窗口闪烁']);
});

test('the cached release can be displayed in either language without a second download', () => {
  const body = '## 更新日志（中文）\n### 新增\n- 搜索模型\n## Changelog (English)\n### Added\n- Search models';
  const cached = JSON.parse(JSON.stringify({ tag: 'v1.6.0', body }));
  const info = readRelayRelease(cached, '1.5.19');
  assert.deepEqual(relayReleaseChanges(info.body, 'zh-TW'), ['搜索模型']);
  assert.deepEqual(relayReleaseChanges(info.body, 'en'), ['Search models']);
});

test('plain prose and numbered lists work and embedded images, markup and commands stay inert', () => {
  assert.deepEqual(relayReleaseChanges('同步当前账号。\n\n修复窗口闪烁。', 'zh'), ['同步当前账号。', '修复窗口闪烁。']);
  const body = [
    "## What's Changed", '1. [Compare models](https://example.org)', '2. <b>Faster</b> switching',
    '- ![preview](https://example.org/demo.png)', '<!-- internal -->', '```sh', '- shell command', '```',
    '## New Contributors', '- @name',
  ].join('\n');
  assert.deepEqual(relayReleaseChanges(body, 'en'), ['Compare models', 'Faster switching']);
  assert.deepEqual(relayReleaseChanges('## 下载与安装\n- 安装程序\n## 致谢\n- 团队', 'zh'), []);
});
