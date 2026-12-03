import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { deleteApp, getApp } from "firebase/app";
import {
  getAuth, GoogleAuthProvider, signInWithCredential
} from "firebase/auth";
import {
  collection, deleteDoc, doc, getDocFromServer, getDocsFromServer,
  getFirestore, setDoc, setLogLevel
} from "firebase/firestore";
import { createCloudClient } from "../cloud/index.mjs";
import recurringWorkspace from "./cloud-series.cjs";

const config = { projectId: "demo-dayfolio", apiKey: "demo-api-key", authDomain: "demo-dayfolio.firebaseapp.com" };
const emulators = { host: "127.0.0.1", authPort: 9099, firestorePort: Number(process.env.DAYFOLIO_TEST_FIRESTORE_PORT || 8080) };
const denied = { code: "permission-denied" };
setLogLevel("silent");

test("refuses to connect a real project configuration to emulator fixtures", () => {
  assert.throws(() => createCloudClient({ projectId: "production" }, { emulators }), { code: "cloud/invalid-emulator-project" });
});

test("Google identities, atomic sync, owner-only rules, and resumable deletion", { timeout: 45000 }, async t => {
  function device() {
    const appName = randomUUID();
    const client = createCloudClient(config, { emulators, appName });
    const app = getApp(appName);
    t.after(() => deleteApp(app));
    return { client, auth: getAuth(app), db: getFirestore(app) };
  }
  function identity() {
    const id = randomUUID();
    return GoogleAuthProvider.credential(JSON.stringify({
      sub: id, email: id + "@example.invalid", email_verified: true
    }));
  }
  const first = device(), second = device(), other = device();
  const credential = identity();
  const { user } = await signInWithCredential(first.auth, credential);
  await signInWithCredential(second.auth, credential);
  const uid = user.uid;
  const ref = db => doc(db, "workspaces", uid);
  await assert.rejects(getDocFromServer(ref(other.db)), denied);
  const otherCredential = identity();
  await signInWithCredential(other.auth, otherCredential);
  await assert.rejects(other.client.readWorkspace(uid), { code: "cloud/identity-changed" });
  await assert.rejects(getDocFromServer(ref(other.db)), denied);
  await assert.rejects(setDoc(ref(other.db), { version: 1, payload: "{}" }), denied);
  await assert.rejects(getDocsFromServer(collection(first.db, "workspaces")), denied);
  await assert.rejects(setDoc(ref(first.db), { version: 2, payload: "{}" }), denied);
  await assert.rejects(setDoc(ref(first.db), { version: 1, payload: "{}", extra: true }), denied);
  assert.deepEqual(await first.client.readWorkspace(uid), { version: 0, workspace: null });

  const updates = [{ tasks: [["synthetic"]] }, { tasks: [] }];
  const saves = await Promise.allSettled([
    first.client.saveWorkspace(uid, 0, updates[0]), second.client.saveWorkspace(uid, 0, updates[1])
  ]);
  assert.equal(saves.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(saves.find(result => result.status === "rejected").reason.code, "cloud/conflict");
  const winner = saves.find(result => result.status === "fulfilled").value;
  assert.deepEqual(await second.client.readWorkspace(uid), winner);

  const observed = new Promise((resolve, reject) => {
    const stop = second.client.watchWorkspace(uid, snapshot => {
      if (snapshot.version === 2) { stop(); resolve(snapshot); }
    }, reject);
    t.after(stop);
  });
  const recurring = recurringWorkspace();
  recurring.series[0].exceptions = {
    "2027-01-04": { done: true }, "2027-01-11": { skipped: true }, "2027-01-18": { date: "2027-01-19" }
  };
  const next = await first.client.saveWorkspace(uid, 1, recurring);
  assert.deepEqual(await observed, next);
  assert.deepEqual((await second.client.readWorkspace(uid)).workspace, recurring);
  await assert.rejects(second.client.saveWorkspace(uid, 1, recurringWorkspace()), { code: "cloud/conflict" });
  await assert.rejects(deleteDoc(ref(first.db)), denied);
  await assert.rejects(first.client.saveWorkspace(uid, 2, { text: "x".repeat(900001) }), { code: "cloud/workspace-too-large" });

  // Advance the client clock to exercise the recent-login check before data removal.
  const now = Date.now;
  try {
    Date.now = () => now() + 360000;
    await assert.rejects(first.client.deleteAccount(uid), { code: "auth/requires-recent-login" });
  } finally {
    Date.now = now;
  }
  assert.deepEqual(await first.client.readWorkspace(uid), next);

  // Simulate interruption immediately after data removal, before Auth deletion.
  await setDoc(ref(first.db), { deleted: true });
  assert.deepEqual((await getDocFromServer(ref(first.db))).data(), { deleted: true });
  await assert.rejects(second.client.readWorkspace(uid), { code: "cloud/account-deleting" });
  await assert.rejects(second.client.saveWorkspace(uid, 2, {}), { code: "cloud/account-deleting" });
  await assert.rejects(setDoc(ref(second.db), { version: 1, payload: "{}" }), denied);
  await first.client.deleteAccount(uid);
  assert.equal(first.auth.currentUser, null);
  await assert.rejects(second.auth.currentUser.reload());
  const otherUid = other.auth.currentUser.uid;
  await other.client.saveWorkspace(otherUid, 0, { tasks: ["delete me"] });
  await other.client.signOut();
  await assert.rejects(other.client.readWorkspace(otherUid), { code: "cloud/identity-changed" });
  await signInWithCredential(other.auth, otherCredential);
  await other.client.deleteAccount(otherUid);
  const newUser = await signInWithCredential(other.auth, identity());
  await other.client.deleteAccount(newUser.user.uid);
  assert.equal(other.auth.currentUser, null);
});
