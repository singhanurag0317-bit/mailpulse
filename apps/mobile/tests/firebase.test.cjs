const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const configure = require('../app.config.js');
const config = require('../app.json').expo;

test('Firebase build accepts only a matching Android client and keeps the app identity', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-android-'));
  const file = path.join(dir,'google-services.json');
  const old = process.env.GOOGLE_SERVICES_JSON;
  process.env.GOOGLE_SERVICES_JSON = file;
  t.after(() => {
    if (old === undefined) delete process.env.GOOGLE_SERVICES_JSON;
    else process.env.GOOGLE_SERVICES_JSON = old;
    fs.rmSync(dir,{recursive:true,force:true});
  });
  assert.throws(()=>configure({config}), /readable/);
  const fixture = {
    project_info:{project_id:'fake', project_number:'123'},
    client:[{client_info:{mobilesdk_app_id:'test',android_client_info:{package_name:config.android.package}},api_key:[{current_key:'synthetic'}]}],
  };
  const write = data => fs.writeFileSync(file, JSON.stringify(data));
  write(fixture);
  const result = configure({config});
  assert.equal(result.android.googleServicesFile, file);
  assert.equal(result.android.package, 'com.mailpulse.app');
  assert.equal(result.extra.eas.projectId, config.extra.eas.projectId);
  write({...fixture,private_key:'synthetic'});
  assert.throws(()=>configure({config}), /Android client/);
  fixture.client[0].client_info.android_client_info.package_name='different.app';
  write(fixture);
  assert.throws(()=>configure({config}), /Android client/);
});
