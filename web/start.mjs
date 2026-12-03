import { createCloudClient } from '../cloud/index.mjs';
import { startAccount } from './account.mjs';

function emptyWorkspace() {
  return {
    version: 1, theme: 'sepia', tasks: [], goals: [], projects: [], checkins: {},
    settings: {available: 240, recovery: 30, daysOff: [0, 6], areaDaysOff: {Personal: []}, offDates: []}
  };
}

async function start() {
  let config;
  const options = {};
  if (DAYFOLIO_EMULATOR) {
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) throw Error('Local test origin required');
    config = {apiKey:'demo-key', appId:'1:123:web:demo', authDomain:'demo-dayfolio.firebaseapp.com', projectId:'demo-dayfolio'};
    options.emulators = {host:'127.0.0.1', firestorePort:DAYFOLIO_TEST_FIRESTORE_PORT};
  } else {
    const response = await fetch('/__/firebase/init.json', {cache:'no-store'});
    if (!response.ok) throw Error('Could not load the Dayfolio configuration');
    config = await response.json();
    if (config.projectId !== 'dayfolio-ad355' || config.appId !== '1:496922899389:web:c870972cc675b85ff598d4') {
      throw Error('Unexpected Firebase project or app');
    }
  }
  const client = createCloudClient(config, options);
  const {validate, counts} = globalThis.FolioData;
  startAccount({client, empty:emptyWorkspace, validate, counts, legacyKey:'dayfolio.workspace.v1'});
  await import('/assets/app.js');
}

start().catch(() => {
  document.getElementById('dayfolio-planner').hidden = true;
  const panel = document.getElementById('dayfolio-account');
  const message = document.createElement('p');
  message.textContent = 'Your workspace could not open. Check your connection and try again.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Try again';
  retry.onclick = () => location.reload();
  panel.replaceChildren(message, retry);
});
