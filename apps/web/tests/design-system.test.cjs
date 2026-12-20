const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const read = path => readFileSync(resolve(__dirname, path), 'utf8');

test('web and native source share the same light and dark palette', () => {
  const css = read('../src/app/globals.css');
  const native = read('../../mobile/src/theme.ts');
  const mappings = {'bg-canvas':'canvas','bg-panel':'panel','bg-elevated':'elevated','border-line':'line','text-ink':'ink','text-muted':'muted','accent':'accent','accent-fg':'accentText'};
  for (const [selector, object] of [[':root','lightColors'],['.dark','darkColors']]) {
    const web = css.match(new RegExp(selector.replace('.', '\\.') + '\\s*\\{([^}]+)\\}'))[1];
    const mobile = native.match(new RegExp(object + ': ThemeColors = \\{([^}]+)\\}'))[1];
    for (const [token,key] of Object.entries(mappings)) {
      const webColor = web.match(new RegExp('--' + token + ':\\s*(#[0-9a-f]{6});'))[1];
      const mobileColor = mobile.match(new RegExp('\\b' + key + ": '#([0-9a-f]{6})'"))[1];
      assert.equal(webColor,'#'+mobileColor,selector+' '+token);
    }
  }
});

test('demo and live workspace use the same shell and tokenized controls, not alternate color themes', () => {
  for (const path of ['../src/app/demo/sample-inbox.tsx','../src/components/CommandCenter.tsx']) {
    const source = read(path);
    assert.match(source, /<WorkspaceHeader/);
    assert.doesNotMatch(source, /\b(?:bg|text|border)-(?:slate|sky|zinc|gray)-\d+/);
  }
  assert.match(read('../src/app/demo/sample-inbox.tsx'), /<RemindersPanel demo/);
  assert.match(read('../src/components/CommandCenter.tsx'), /<RemindersPanel/);
  assert.match(read('../src/components/RemindersPanel.tsx'), /{!demo && <ScheduledDeliveryStatus/);
  assert.match(read('../src/app/layout.tsx'), /<WorkspaceTheme>/);
  assert.match(read('../src/components/WorkspaceHeader.tsx'), /<ThemeToggle/);
});
