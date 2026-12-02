import { initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver, browserSessionPersistence, connectAuthEmulator,
  deleteUser, getIdTokenResult, GoogleAuthProvider, initializeAuth, onAuthStateChanged,
  reauthenticateWithPopup, signInWithPopup, signOut
} from "firebase/auth";
import {
  connectFirestoreEmulator, doc, getDocFromServer, initializeFirestore, memoryLocalCache,
  onSnapshot, runTransaction
} from "firebase/firestore";

function error(code, message) {
  return Object.assign(new Error(message), { code });
}

function unpack(snapshot) {
  if (!snapshot.exists()) return { version: 0, workspace: null };
  const data = snapshot.data();
  if (data.deleted) throw error("cloud/account-deleting", "Account deletion is in progress.");
  return { version: data.version, workspace: JSON.parse(data.payload) };
}

export function createCloudClient(config, { emulators, appName } = {}) {
  if (emulators && !config.projectId?.startsWith("demo-")) {
    throw error("cloud/invalid-emulator-project", "Emulator tests require a demo project.");
  }
  const app = initializeApp(config, appName);
  const auth = initializeAuth(app, {
    persistence: browserSessionPersistence,
    ...(typeof window === "undefined" ? {} : { popupRedirectResolver: browserPopupRedirectResolver })
  });
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  if (emulators) {
    const { host = "127.0.0.1", authPort = 9099, firestorePort = 8080 } = emulators;
    connectAuthEmulator(auth, `http://${host}:${authPort}`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, firestorePort);
  }

  function userFor(uid) {
    const user = auth.currentUser;
    if (!uid || !user || user.uid !== uid) {
      throw error("cloud/identity-changed", "The signed-in account changed.");
    }
    return user;
  }
  function reference(uid) {
    userFor(uid);
    return doc(db, "workspaces", uid);
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return {
    onUserChanged: listener => onAuthStateChanged(auth, listener),
    signIn: () => signInWithPopup(auth, provider),
    signOut: () => signOut(auth),
    reauthenticate: uid => reauthenticateWithPopup(userFor(uid), provider),
    async readWorkspace(uid) {
      const snapshot = await getDocFromServer(reference(uid));
      userFor(uid);
      return unpack(snapshot);
    },
    watchWorkspace(uid, listener, onError) {
      return onSnapshot(reference(uid), { includeMetadataChanges: true }, snapshot => {
        if (auth.currentUser?.uid !== uid || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
        let record;
        try { record = unpack(snapshot); } catch (cause) { onError(cause); return; }
        listener(record);
      }, cause => { if (auth.currentUser?.uid === uid) onError(cause); });
    },
    async saveWorkspace(uid, expectedVersion, workspace) {
      const ref = reference(uid);
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || !workspace || typeof workspace !== "object" || Array.isArray(workspace)) {
        throw error("cloud/invalid-workspace", "Expected a workspace object and a nonnegative version.");
      }
      const payload = JSON.stringify(workspace);
      if (new TextEncoder().encode(payload).length > 900000) {
        throw error("cloud/workspace-too-large", "The workspace exceeds the cloud storage limit.");
      }
      const version = expectedVersion + 1;
      await runTransaction(db, async tx => {
        const current = unpack(await tx.get(ref));
        userFor(uid);
        if (current.version !== expectedVersion) throw error("cloud/conflict", "Another device saved a newer workspace.");
        tx.set(ref, { version, payload });
      });
      userFor(uid);
      return { version, workspace: JSON.parse(payload) };
    },
    async deleteAccount(uid) {
      const user = userFor(uid);
      const token = await getIdTokenResult(user, true);
      if (Date.now() - Date.parse(token.authTime) >= 300000) {
        throw error("auth/requires-recent-login", "Sign in again to delete your account.");
      }
      const ref = reference(uid);
      await runTransaction(db, async tx => {
        const snapshot = await tx.get(ref);
        userFor(uid);
        if (snapshot.data()?.deleted !== true) tx.set(ref, { deleted: true });
      });
      await deleteUser(userFor(uid));
    }
  };
}
