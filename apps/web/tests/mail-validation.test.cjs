const assert = require('node:assert/strict');
const { test } = require('node:test');
const { SendSchema, replyHeaders, normalizedReplySubject } = require('../.test-build/mail-validation.js');

const good = { accountId: '123e4567-e89b-42d3-a456-426614174000', to: 'a@example.com, b@example.com', subject: 'Hello', body: 'Message' };
test('send validation accepts plain address lists and bounds body size', () => {
  assert.ok(SendSchema.safeParse(good).success);
  assert.equal(SendSchema.safeParse({...good, body:' '.repeat(8)}).success,false);
  assert.equal(SendSchema.safeParse({...good, body:'a'.repeat(100001)}).success,false);
});
test('send validation rejects header injection, bad recipients and account IDs', () => {
  for (const input of [{to:'a@example.com\r\nBcc: victim@example.com'}, {cc:'not mail'}, {subject:'hi\r\nBcc: x@y.com'}, {accountId:'fake'}, {threadId:'../../other'}]) {
    assert.equal(SendSchema.safeParse({...good,...input}).success,false);
  }
});
test('reply headers use verified provider message ID and discard malformed references', () => {
  assert.equal(replyHeaders([{name:'Message-ID',value:'bad\r\nBcc: x@y.com'}]), null);
  assert.deepEqual(replyHeaders([{name:'Message-ID',value:'<m@example.com>'},{name:'References',value:'<old@example.com> garbage <m@example.com>'},{name:'Subject',value:'Re: Subject'}]),
    {inReplyTo:'<m@example.com>',references:'<old@example.com> <m@example.com>',subject:'Re: Subject'});
  assert.equal(normalizedReplySubject('RE: Re: Subject'), 'subject');
});
