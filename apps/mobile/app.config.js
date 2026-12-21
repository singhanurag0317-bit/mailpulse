const fs = require('node:fs');
const path = require('node:path');

// EAS file variables resolve to a path on the build worker. Never bundle a server credential.
module.exports = ({ config }) => {
  const local = path.join(__dirname, 'google-services.json');
  const file = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(local) ? local : null);
  if (!file && process.env.EAS_BUILD === 'true' && process.env.MAILPULSE_REQUIRE_FIREBASE === '1') {
    throw new Error('Add GOOGLE_SERVICES_JSON to the Expo preview environment before building notifications.');
  }
  if (!file) return config;
  let androidConfig;
  try {
    androidConfig = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error('GOOGLE_SERVICES_JSON must point to a readable Firebase Android JSON file.');
  }
  const matches = androidConfig?.client?.some?.(client =>
    client?.client_info?.android_client_info?.package_name === config.android.package &&
    client.client_info.mobilesdk_app_id && client.api_key?.some(key => key.current_key)
  );
  if (!matches || !androidConfig.project_info?.project_id || !androidConfig.project_info?.project_number ||
      androidConfig.private_key || androidConfig.type === 'service_account') {
    throw new Error('Use the Firebase Android client file for ' + config.android.package + '.');
  }
  return {
    ...config,
    android: { ...config.android, googleServicesFile: file },
  };
};
