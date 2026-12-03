// Only authenticated, server-confirmed snapshots can unlock the planner.
const clone = value => JSON.parse(JSON.stringify(value));
const listeners = new Set();
let active = null;
export const DayfolioOnline = {
  initial: () => active?.current() ?? null,
  save: value => active?.save(value) ?? false,
  savePlan: (base, next) => active?.savePlan(base, next) ?? false,
  subscribe(listener) {
    listeners.add(listener);
    listener(this.initial());
    return () => listeners.delete(listener);
  }
};
globalThis.DayfolioOnline = DayfolioOnline;

export function startAccount({ client, empty, validate, counts = globalThis.FolioData?.counts, legacyKey }) {
  active?.dispose();
  const panel = document.getElementById('dayfolio-account');
  const planner = document.getElementById('dayfolio-planner');
  let user = null, epoch = 0, version = 0, data = null, dirty = false;
  let writing = false, deferred = null, remote = null, stopped = false;
  let unsubscribe = null, timer = null, fault = '', deleting = false, transitioning = false;
  let removeAuth = () => {}, connection = 0, menu = null, notice = '';

  let pendingPlan = null;

  function checked(value) {
    if (value?.version !== 1) throw Error('Choose a valid version 1 Dayfolio backup.');
    const normalized = validate(value);
    if (normalized === false) throw Error('Choose a valid version 1 Dayfolio backup.');
    return clone(normalized && typeof normalized === 'object' ? normalized : value);
  }
  function publish() {
    planner.hidden = true;
    for (const listener of listeners) listener(data === null ? null : clone(data));
    planner.hidden = data === null;
  }
  function reset(next) {
    ++epoch;
    menu = null; notice = ''; planner.inert = false;
    clearTimeout(timer);
    unsubscribe?.();
    unsubscribe = null;
    user = next; version = 0; data = null; dirty = false;
    pendingPlan = null; writing = false; deferred = null; remote = null; fault = ''; deleting = false;
    publish();
    render();
    return epoch;
  }
  function receive(record) {
    if (writing) {
      if (!deferred || record.version >= deferred.version) deferred = record;
      return;
    }
    if (data && (record.version <= version || (remote && record.version < remote.version))) return;
    const contents = checked(record.workspace ?? empty());
    // Reconnection can reveal our last commit after an acknowledgement was lost.
    // The same compact workspace is already saved, including its occurrence edits.
    if (dirty && JSON.stringify(contents) === JSON.stringify(data)) {
      dirty = false;
      pendingPlan = null;
      remote = null;
      fault = '';
      version = record.version;
    } else if (dirty) remote = { version: record.version, workspace: contents };
    else {
      data = contents;
      version = record.version;
      publish();
    }
    render();
  }
  function showError(cause) {
    fault = cause?.code === 'cloud/workspace-too-large'
      ? 'This workspace exceeds the cloud size limit. Export your changes or reduce the workspace and retry.'
      : 'Could not sync. Check your connection and retry.';
    if (cause?.code === 'cloud/account-deleting') {
      reset(user);
      deleting = true;
      fault = 'Account deletion is in progress. Choose Delete account to finish.';
    }
    render();
  }
  async function connect() {
    if (!user) return;
    const token = epoch, attempt = ++connection;
    const current = () => token === epoch && attempt === connection;
    unsubscribe?.();
    unsubscribe = null;
    fault = '';
    render();
    try {
      const record = await client.readWorkspace(user.uid);
      if (!current()) return;
      receive(record);
      unsubscribe = client.watchWorkspace(user.uid, next => {
        if (!current()) return;
        try { receive(next); } catch (e) { showError(e); }
      }, e => { if (current()) showError(e); });
      schedule();
    } catch (e) { if (current()) showError(e); }
  }
  function schedule() {
    clearTimeout(timer);
    if (dirty && !writing && !remote && !fault && navigator.onLine && !transitioning)
      timer = setTimeout(flush, 350);
  }
  async function flush() {
    if (!dirty || writing || !user || remote || transitioning || fault || !navigator.onLine) return;
    const token = epoch, sent = data, sentPlan = pendingPlan;
    writing = true;
    render();
    try {
      const saved = await client.saveWorkspace(user.uid, version, clone(sent));
      if (token !== epoch) return;
      version = saved.version;
      if (pendingPlan === sentPlan) pendingPlan = null;
      dirty = data !== sent;
    } catch (e) {
      if (token !== epoch) return;
      if (e?.code === 'cloud/conflict') {
        try {
          const newer = await client.readWorkspace(user.uid);
          if (epoch === token) deferred = !deferred || newer.version >= deferred.version ? newer : deferred;
        } catch (readError) { if (epoch === token) showError(readError); }
      } else showError(e);
    } finally {
      if (epoch === token) {
        writing = false;
        const next = deferred;
        deferred = null;
        try { if (next) receive(next); } catch (e) { showError(e); }
        schedule();
        render();
      }
    }
  }
  function save(value) {
    if (!data || transitioning) return false;
    const next = checked(value);
    if (JSON.stringify(next) === JSON.stringify(data)) return true;
    data = next;
    dirty = true;
    schedule();
    render();
    return true;
  }
  function savePlan(base, next) {
    if (!user || !data || deleting || transitioning || remote || deferred ||
        JSON.stringify(base) !== JSON.stringify(data)) return false;
    const value = checked(next);
    if (JSON.stringify(value) === JSON.stringify(data)) return false;
    // The token travels with any edits made before this plan's revision reaches the server.
    pendingPlan = {};
    data = value;
    dirty = true;
    schedule();
    render();
    return true;
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:'application/json'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dayfolio-backup.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function importText(text, token) {
    if (token !== epoch || !data || transitioning) return;
    try {
      const imported = checked(JSON.parse(text));
      if (new TextEncoder().encode(JSON.stringify(imported)).length > 900000) {
        alert('This backup exceeds the 900,000-byte cloud workspace limit.');
        return;
      }
      if (confirm('Replace the workspace for ' + identity() + ' with ' + counts(imported) + '? This also replaces any unsaved edits.')) {
        save(imported);
        publish();
      }
    } catch { alert('Choose a valid version 1 Dayfolio backup.'); }
  }
  const identity = () => user?.email || user?.uid || '';
  function leaveAllowed() {
    return !dirty || confirm('Leave and discard unsaved edits? Cancel to export or finish syncing first.');
  }
  async function signOut(switching) {
    if (!leaveAllowed()) return;
    const previous = user;
    transitioning = true;
    const token = reset(null);
    try { await client.signOut(); }
    catch {
      if (epoch === token) { reset(previous); if (previous) await connect(); }
    } finally {
      transitioning = false;
      if (switching && !user) fault = 'Choose Sign in with Google to open another account.';
      render();
    }
  }
  async function destroy() {
    if (!confirm('Permanently delete the Dayfolio account and workspace for ' + identity() + '? This cannot be undone.')) return;
    const uid = user.uid, token = epoch;
    transitioning = true;
    planner.inert = true;
    clearTimeout(timer);
    render();
    let verified = false;
    try {
      await client.reauthenticate(uid);
      if (epoch !== token) return;
      verified = true;
      await client.deleteAccount(uid);
      if (epoch === token) reset(null);
    } catch {
      if (epoch === token) {
        if (verified) await connect();
        if (epoch === token) notice = verified
          ? 'Deletion did not finish. Choose Delete account to retry.'
          : 'Verification did not finish. Your workspace is still open.';
      }
    } finally {
      transitioning = false;
      planner.inert = false;
      schedule();
      render();
    }
  }
  function chooseFile() {
    const token = epoch;
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files[0];
      if (!file || epoch !== token) return;
      if (file.size > 10 * 1024 * 1024) { alert('Choose a backup smaller than 10 MiB.'); return; }
      try { importText(await file.text(), token); }
      catch { if (epoch === token) alert('Could not read the selected file.'); }
    };
    input.click();
  }
  function chooseLegacy() {
    try {
      const value = localStorage.getItem(legacyKey);
      if (value === null) alert('No legacy Dayfolio workspace was found on this origin.');
      else importText(value, epoch);
    } catch { alert('Browser storage is unavailable.'); }
  }
  function render() {
    const wasOpen = Boolean(menu?.open);
    const focusKey = panel.contains(document.activeElement) ? document.activeElement?.dataset.action : null;
    panel.replaceChildren();
    panel.className = data ? 'workspace-account' : 'workspace-gate';
    const controls = new Map();
    function element(tag, text, parent = panel) {
      const el = document.createElement(tag);
      el.textContent = text;
      parent.append(el);
      return el;
    }
    function button(label, action, parent = panel, key = label) {
      const el = element('button', label, parent);
      el.type = 'button'; el.onclick = action;
      el.dataset.action = key;
      controls.set(key, el);
      el.disabled = transitioning;
      return el;
    }
    if (!data) {
      element('h1', 'Your Dayfolio workspace');
      if (!user) element('p', 'Sign in with Google to save your plan and open it on another device.').className = 'account-intro';
    }
    const status = element('span','');
    status.className = 'dayfolio-account-status';
    status.setAttribute('role', 'status');
    const message = !navigator.onLine ? (dirty ? 'Offline · edits in memory only' : 'Offline')
      : remote ? (pendingPlan ? 'Another device changed the schedule. Open the cloud copy and review your plan again.'
        : 'Another device saved changes. Choose which copy to keep.')
      : fault || (transitioning ? 'Please wait…' : deleting ? 'Deleting account…' : !user ? ''
      : !data ? 'Loading workspace…' : writing ? 'Saving…' : dirty ? 'Unsaved edits' : 'Up to date');
    status.textContent = [identity(),message,notice].filter(Boolean).join(' · ');
    status.hidden = !status.textContent;
    if (!user) {
      button('Sign in with Google', async () => {
        const token = epoch;
        try { await client.signIn(); } catch { if (token === epoch) { fault = 'Sign-in did not finish. Try again.'; render(); } }
      }).className = 'account-primary';
      element('p','Moving from the standalone planner? Open your original HTML file, go to Settings, and choose Download backup. After signing in here, open Account and choose Import backup.').className = 'account-migration';
      controls.get(focusKey)?.focus({preventScroll:true});
      return;
    }
    if (remote) {
      button('Use cloud copy', () => {
        if (!confirm('Discard your unsaved edits and open the cloud copy?')) return;
        dirty = false; pendingPlan = null; fault = '';
        const next = remote; remote = null;
        receive(next);
      });
      if (!pendingPlan) button('Keep my edits', () => {
        if (!confirm('Replace the newer cloud copy for ' + identity() + ' with your edits?')) return;
        version = remote.version; remote = null; fault = '';
        schedule(); render();
      });
    }
    if (fault && !deleting) button('Retry sync', connect);
    menu = element('details','');
    menu.className = 'account-menu';
    menu.open = wasOpen;
    const summary = element('summary','Account',menu);
    summary.dataset.action = 'account-menu';
    controls.set('account-menu', summary);
    const actions = element('div','',menu);
    actions.className = 'account-actions';
    if (data) {
      button(dirty ? 'Export unsaved copy' : 'Export backup', download, actions, 'export');
      button('Import backup', chooseFile, actions);
      if (legacyKey) button('Import from this browser', chooseLegacy, actions);
    }
    button('Switch account', () => signOut(true), actions);
    button('Sign out', () => signOut(false), actions);
    button('Delete account', destroy, actions).className = 'account-destructive';
    menu.onkeydown = event => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        summary.focus();
      }
    };
    if (focusKey) (controls.get(focusKey) ?? summary).focus({preventScroll:true});
  }
  function online() { if (user && !deleting && !transitioning) connect(); else render(); }
  function beforeUnload(event) {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  }
  function dispose() {
    stopped = true;
    removeAuth();
    window.removeEventListener('online', online);
    window.removeEventListener('offline', render);
    window.removeEventListener('beforeunload', beforeUnload);
    reset(null);
    active = null;
  }
  active = { current: () => data && clone(data), save, savePlan, dispose };
  reset(null);
  removeAuth = client.onUserChanged(next => {
    if (stopped || (next && next.uid === user?.uid)) return;
    reset(next);
    if (next) connect();
  });
  window.addEventListener('online', online);
  window.addEventListener('offline', render);
  window.addEventListener('beforeunload', beforeUnload);
  return DayfolioOnline;
}
