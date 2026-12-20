const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');

test('Android controls have labels independent of the icon assets', () => {
  const app = read('App.tsx');
  assert.doesNotMatch(app, /@expo\/vector-icons/);
  for (const text of ['Menu','Refresh','Light','Dark','Star','Unstar']) {
    assert.ok(app.split('\n').some(line => line.includes('<Text ') && line.includes(text)), text);
  }
});

test('every icon is statically required and has a high resolution PNG', () => {
  const registry = read('src/icons.ts');
  const files = fs.readdirSync(path.join(__dirname,'../assets/icons')).filter(name=>name.endsWith('.png'));
  assert.equal(files.length,29);
  for (const file of files) {
    assert.ok(registry.includes("require('../assets/icons/"+file+"')"), file);
    const png = fs.readFileSync(path.join(__dirname,'../assets/icons',file));
    assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),96);
    assert.equal(png.readUInt32BE(20),96);
  }
});
