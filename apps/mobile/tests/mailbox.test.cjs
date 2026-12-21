const {test} = require('node:test');
const assert = require('node:assert/strict');
const {replyAddress, distinctThreads, reminderGroup} = require('../src/mailbox.ts');
const {darkColors, lightColors} = require('../src/theme.ts');

test('reply skips owner and never invents a recipient', () => {
  const thread = {accountEmail:'owner@example.org', messages:[{fromEmail:'OWNER@example.org',to:[]}]};
  assert.equal(replyAddress(thread),'');
  thread.messages[0].to.push('Team <team@example.org>');
  assert.equal(replyAddress(thread),'team@example.org');
  thread.messages.unshift({fromEmail:'person@example.org',to:[]});
  assert.equal(replyAddress(thread),'person@example.org');
});
test('pages merge without duplicate threads', () => {
  assert.deepEqual(distinctThreads([{id:1}],[{id:1,read:true},{id:2}]),[{id:1,read:true},{id:2}]);
});
test('pending reminder groups respect deadlines', () => {
  assert.equal(reminderGroup(new Date(0).toISOString(),false,0),'Due');
  assert.equal(reminderGroup(new Date(1).toISOString(),false,0),'Next 24 hours');
  assert.equal(reminderGroup(new Date(1).toISOString(),true,0),'Completed');
});
function luminance(hex){
  const [r,g,b] = hex.slice(1).match(/../g).map(n=>parseInt(n,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return 0.2126*r+0.7152*g+0.0722*b;
}
test('button text, mailbox addresses and labels have 4.5:1 contrast',()=>{
  for(const c of [lightColors,darkColors]) for(const [a,b] of [[c.accent,c.accentText],[c.accent,c.accentSoft],[c.muted,c.panel],[c.accent,c.panel]]){
    const [lo,hi] = [luminance(a),luminance(b)].sort((a,b)=>a-b);
    assert.ok((hi+.05)/(lo+.05)>=4.5);
  }
});

test('tracker shares only supplied records and quotes spreadsheet formulas', () => {
  const {applicationCsv} = require('../src/mailbox.ts');
  const data = applicationCsv([{company:' =1',role:'A,"B"',status:'Applied',notes:'@SUM',updatedAt:'today'}]);
  assert.equal(data.split('\r\n').length,2);
  assert.ok(data.includes("' =1"));
  assert.ok(data.includes("'@SUM"));
  assert.ok(data.includes('"A,""B"""'));
});
