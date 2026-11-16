// Firestore security-rules regression tests (run against the local emulator).
//   npm run test:rules        (needs Java; firebase-tools@13 runs on Java 17+)
// Every "attack" test must fail-to-write; every "flow" test must succeed.
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import {
  doc, getDoc, setDoc, addDoc, deleteDoc, updateDoc, collection, getDocs,
  query, where, serverTimestamp,
} from "firebase/firestore";

const RULES = process.env.RULES_PATH ?? new URL("../firestore.rules", import.meta.url).pathname;
let env;

const B1 = "B11200001", B2 = "B11200002";
const ctx = {
  b1: () => env.authenticatedContext("uid-b1", { email: `${B1.toLowerCase()}@mail.ntust.edu.tw` }).firestore(),
  b2: () => env.authenticatedContext("uid-b2", { email: `${B2.toLowerCase()}@mail.ntust.edu.tw` }).firestore(),
  offRoster: () => env.authenticatedContext("uid-x", { email: "b99999999@mail.ntust.edu.tw" }).firestore(),
  gmail: () => env.authenticatedContext("uid-g", { email: "attacker@gmail.com" }).firestore(),
  fakeTeacher: () => env.authenticatedContext("uid-ft", { email: "tswu@mail.ntust.edu.tw" }).firestore(),
  admin: () => env.authenticatedContext("uid-admin", { email: "me@stanleyowen.com" }).firestore(),
  anon: () => env.unauthenticatedContext().firestore(),
};

function grade(over = {}, scoreOver = {}) {
  const scores = { topicMastery: 25, contentRichness: 25, narrativeSkill: 15, presentationSkill: 8, teamwork: 8, ...scoreOver };
  return {
    stage: "midterm", graderId: B1, graderName: "Alice", targetId: B2, targetName: "Bob",
    scores, total: Object.values(scores).reduce((a, b) => a + b, 0),
    comment: "good", submittedAt: serverTimestamp(), ...over,
  };
}
const gid = (stage = "midterm", g = B1, t = B2) => `${stage}_${g}_${t}`;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-ntust-grading",
    firestore: { rules: readFileSync(RULES, "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, "students", B1), { id: B1, studentId: B1, name: "Alice" });
    await setDoc(doc(db, "students", B2), { id: B2, studentId: B2, name: "Bob" });
    await setDoc(doc(db, "settings", "grading"), { midtermOpen: true, finalOpen: false });
    await setDoc(doc(db, "admins", "uid-admin"), { email: "me@stanleyowen.com" });
    await setDoc(doc(db, "grades", "legacyRandomId"), { ...grade(), submittedAt: new Date() });
    await setDoc(doc(db, "grades", gid("midterm", B2, B1)), { ...grade({ graderId: B2, graderName: "Bob", targetId: B1, targetName: "Alice" }), submittedAt: new Date() });
  });
});

// ── Attacks that must be blocked ────────────────────────────────────────────
test("unauthenticated: cannot read anything", async () => {
  await assertFails(getDocs(collection(ctx.anon(), "students")));
  await assertFails(getDoc(doc(ctx.anon(), "settings", "grading")));
});
test("non-NTUST account cannot read roster, register, or grade", async () => {
  const db = ctx.gmail();
  await assertFails(getDocs(collection(db, "students")));
  await assertFails(setDoc(doc(db, "students_auth", "uid-g"), { studentId: B1, name: "Alice", uid: "uid-g", registeredAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "grades", "midterm_B11200001_B11200002"), grade()));
});
test("off-roster NTUST account cannot register, list roster, or grade", async () => {
  const db = ctx.offRoster();
  await assertFails(setDoc(doc(db, "students_auth", "uid-x"), { studentId: "B99999999", name: "X", uid: "uid-x", registeredAt: serverTimestamp() }));
  await assertFails(getDocs(collection(db, "students")));
  await assertFails(setDoc(doc(db, "grades", gid("midterm", "B99999999")), grade({ graderId: "B99999999" })));
});
test("student cannot forge students_auth (other ID, wrong name, other uid, edits)", async () => {
  const db = ctx.b1();
  await assertFails(setDoc(doc(db, "students_auth", "uid-b1"), { studentId: B2, name: "Bob", uid: "uid-b1", registeredAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "students_auth", "uid-b1"), { studentId: B1, name: "Mallory", uid: "uid-b1", registeredAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "students_auth", "uid-b2"), { studentId: B1, name: "Alice", uid: "uid-b2", registeredAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(db, "students_auth", "uid-b1"), { studentId: B1, name: "Alice", uid: "uid-b1", registeredAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, "students_auth", "uid-b1"), { studentId: B2 }));
});
test("student cannot grade as someone else", async () => {
  const db = ctx.b1();
  await assertFails(setDoc(doc(db, "grades", gid("midterm", B2, B1)), grade({ graderId: B2, graderName: "Bob", targetId: B1, targetName: "Alice" })));
  await assertFails(setDoc(doc(db, "grades", gid()), grade({ graderId: B2 })));
});
test("student cannot ballot-stuff with random IDs", async () => {
  await assertFails(addDoc(collection(ctx.b1(), "grades"), grade()));
  await assertFails(setDoc(doc(ctx.b1(), "grades", "midterm_B11200001_B11200002_2"), grade()));
});
test("student cannot submit out-of-range / malformed scores", async () => {
  const db = ctx.b1();
  for (const bad of [
    grade({}, { topicMastery: 999 }),
    grade({}, { teamwork: -50 }),
    grade({}, { topicMastery: 25.5 }),
    grade({}, { topicMastery: "30" }),
    grade({ total: 100 }),
    grade({ extra: "x" }),
    grade({ scores: { topicMastery: 30, contentRichness: 30, narrativeSkill: 20, presentationSkill: 10, teamwork: 10, bonus: 100 }, total: 200 }),
    grade({ targetName: "<b>someone</b>" }),
    grade({ graderName: "Not Alice" }),
    grade({ comment: "x".repeat(2001) }),
    grade({ submittedAt: new Date("2020-01-01") }),
  ]) await assertFails(setDoc(doc(db, "grades", gid()), bad));
});
test("student cannot grade a non-roster target or a closed stage", async () => {
  const db = ctx.b1();
  await assertFails(setDoc(doc(db, "grades", gid("midterm", B1, "B99999999")), grade({ targetId: "B99999999", targetName: "X" })));
  await assertFails(setDoc(doc(db, "grades", gid("final")), grade({ stage: "final" })));
});
test("student cannot read others' grades or list all grades", async () => {
  const db = ctx.b1();
  await assertFails(getDoc(doc(db, "grades", gid("midterm", B2, B1))));
  await assertFails(getDocs(collection(db, "grades")));
  await assertFails(getDocs(query(collection(db, "grades"), where("targetId", "==", B1))));
});
test("student cannot overwrite others' grades or retarget their own", async () => {
  const db = ctx.b1();
  await assertFails(setDoc(doc(db, "grades", gid("midterm", B2, B1)), grade({ graderId: B2, graderName: "Bob", targetId: B1, targetName: "Alice" })));
  await assertFails(setDoc(doc(db, "grades", "legacyRandomId"), grade({ targetId: B1, targetName: "Alice" })));
  await assertFails(deleteDoc(doc(db, "grades", "legacyRandomId")));
});
test("student cannot touch settings, roster, adjustments, admins", async () => {
  const db = ctx.b1();
  await assertFails(setDoc(doc(db, "settings", "grading"), { midtermOpen: true, finalOpen: true }));
  await assertFails(setDoc(doc(db, "students", "B11200003"), { id: "B11200003", studentId: "B11200003", name: "Eve" }));
  await assertFails(setDoc(doc(db, "adjustments", `midterm_${B1}`), { adjustedScore: 100 }));
  await assertFails(getDocs(collection(db, "adjustments")));
  await assertFails(setDoc(doc(db, "admins", "uid-b1"), {}));
  await assertFails(getDocs(collection(db, "admins")));
});
test("registering a teacher email does NOT grant admin", async () => {
  const db = ctx.fakeTeacher();
  await assertFails(getDocs(collection(db, "grades")));
  await assertFails(setDoc(doc(db, "settings", "grading"), { midtermOpen: true, finalOpen: true }));
  await assertFails(getDocs(collection(db, "students_auth")));
});

// ── Legitimate flows that must keep working ─────────────────────────────────
test("registration: student reads own roster entry and creates profile", async () => {
  const db = ctx.b1();
  await assertSucceeds(getDoc(doc(db, "students", B1)));
  await assertSucceeds(setDoc(doc(db, "students_auth", "uid-b1"), { studentId: B1, name: "Alice", uid: "uid-b1", registeredAt: serverTimestamp() }));
  await assertSucceeds(getDoc(doc(db, "students_auth", "uid-b1")));
  await assertSucceeds(getDoc(doc(ctx.offRoster(), "students", "B99999999"))); // shows "not on roster" message
});
test("grading: list roster, query own grades, create, update, update legacy", async () => {
  const db = ctx.b1();
  await assertSucceeds(getDocs(collection(db, "students")));
  await assertSucceeds(getDoc(doc(db, "settings", "grading")));
  await assertSucceeds(getDoc(doc(db, "admins", "uid-b1"))); // admin-status probe
  await assertSucceeds(getDocs(query(collection(db, "grades"), where("graderId", "==", B1), where("targetId", "==", B2), where("stage", "==", "midterm"))));
  await assertSucceeds(setDoc(doc(db, "grades", "legacyRandomId"), grade({}, { teamwork: 10 })));
  await assertSucceeds(setDoc(doc(db, "grades", gid("midterm", B1, B1)), grade({ targetId: B1, targetName: "Alice" })));
  await assertSucceeds(setDoc(doc(db, "grades", gid("midterm", B1, B1)), grade({ targetId: B1, targetName: "Alice", comment: "edited" })));
  await assertSucceeds(setDoc(doc(db, "grades", gid()), grade({}, { topicMastery: 0, contentRichness: 30, narrativeSkill: 20, presentationSkill: 10, teamwork: 10 })));
});
test("admin: full management access", async () => {
  const db = ctx.admin();
  await assertSucceeds(getDocs(collection(db, "grades")));
  await assertSucceeds(getDocs(collection(db, "students_auth")));
  await assertSucceeds(getDocs(collection(db, "adjustments")));
  await assertSucceeds(setDoc(doc(db, "settings", "grading"), { midtermOpen: false, finalOpen: true }));
  await assertSucceeds(setDoc(doc(db, "students", "B11200003"), { id: "B11200003", studentId: "B11200003", name: "Carol" }));
  await assertSucceeds(deleteDoc(doc(db, "students", "B11200003")));
  await assertSucceeds(setDoc(doc(db, "adjustments", `midterm_${B1}`), { stage: "midterm", targetId: B1, targetName: "Alice", adjustedScore: 88 }));
  await assertSucceeds(getDoc(doc(db, "admins", "uid-admin")));
  await assertFails(setDoc(doc(db, "settings", "grading"), { midtermOpen: true, finalOpen: true, evil: 1 }));
});
test("admin: roster IDs must be uppercase and consistent", async () => {
  const db = ctx.admin();
  await assertFails(setDoc(doc(db, "students", "b11200003"), { id: "b11200003", studentId: "b11200003", name: "Carol" }));
  await assertFails(setDoc(doc(db, "students", "B11200003"), { id: "B11200003", studentId: "B11200004", name: "Carol" }));
  await assertFails(setDoc(doc(db, "students", "B11200003"), { id: "B11200003", studentId: "B11200003", name: "" }));
  await assertFails(setDoc(doc(db, "students", "B 1120"), { id: "B 1120", studentId: "B 1120", name: "Carol" }));
  await assertSucceeds(setDoc(doc(db, "students", "B11200003"), { id: "B11200003", studentId: "B11200003", name: "Carol", className: "A" }));
});
