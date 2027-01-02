/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS test harness. */
const assert = require("node:assert/strict");
const { loader, MemoryStorage } = require("./check-storage-regressions.cjs");

async function check() {
  const files = new Map();
  const storage = new MemoryStorage();
  const directory = (path) => ({
    name: path,
    queryPermission: async () => "granted",
    getDirectoryHandle: async (name) => directory(path + "/" + name),
    async getFileHandle(name, options) {
      const key = path + "/" + name;
      if (!files.has(key) && !options?.create) throw new DOMException("Missing", "NotFoundError");
      return {
        getFile: async () => ({ text: async () => files.get(key) }),
        createWritable: async () => ({ write: async (value) => files.set(key, value), close: async () => {} }),
      };
    },
  });
  const vault = directory("Test");
  const request = (result) => {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  };
  const db = { close() {}, transaction: () => ({ objectStore: () => ({ get: () => request(vault) }) }) };
  const window = Object.assign(new EventTarget(), { location: { origin: "https://test.example" }, showDirectoryPicker() {} });
  const load = loader({
    "@/lib/browser-records": { browserRecords: storage, browserRecordKeys: () => [...storage.data.keys()] },
    "@/lib/journals": { listJournals: () => [] },
    "@/lib/success-journals": { listSuccessJournals: () => [] },
  }, { window, indexedDB: { open: () => request(db) }, navigator: { locks: { request: (_, fn) => fn() } } });
  const { exportReflectionsToObsidian, syncReflectionsToConnectedObsidian } = load("@/lib/obsidian-export");
  const { savePeriodReview } = load("@/lib/period-reviews");
  const { saveFitnessHistory } = load("@/lib/fitness-history");
  const { saveFitnessReflection } = load("@/lib/fitness-reflections");
  const date = "2027-02-01";
  savePeriodReview("weekly", date, "weekly text", ["data:image/png;base64,AA=="]);
  savePeriodReview("monthly", date, "monthly text", ["data:image/png;base64,AQ=="]);
  saveFitnessHistory({ date, trainingTitle: "背部", values: { "旧动作": "20kg × 8\n备注" } });
  saveFitnessReflection(date, "训练反思");
  saveFitnessReflection("2027-02-02", "休息日反思");
  const result = await exportReflectionsToObsidian();
  const root = "Test/00Raw/Personal/Weekly-reviews/MyMind";
  const review = root + "/复盘手记";
  assert.equal(result.imageCount, 2);
  for (const [label, kind] of [["周总结", "weekly"], ["月总结", "monthly"]]) {
    const text = files.get(review + "/周月年/" + date + " " + label + ".md");
    assert.ok(text.includes(kind + " text") && text.includes(kind + "-" + date + "-1.png"));
    assert.ok(files.has(review + "/附件/" + kind + "-" + date + "-1.png"));
  }
  const note = root + "/Exercise/" + date + " 健身记录.md";
  const first = files.get(note);
  for (const field of ["背部", "旧动作", "20kg × 8", "备注", "训练反思"]) assert.ok(first.includes(field));
  assert.ok(files.get(root + "/Exercise/2027-02-02 健身记录.md").includes("休息日反思"));
  const plan = files.get(root + "/Exercise/健身训练计划.md");
  for (const field of ["坐姿卷腹", "练三休一：胸腹 → 背腹 → 肩腹 → 休息", "练四休一：胸腹 → 背腹 → 肩腹 → 腿 → 休息"]) {
    assert.ok(plan.includes(field));
  }
  files.set(note, first + "\n手写批注");
  saveFitnessReflection(date, "修改后的反思");
  const count = files.size;
  assert.ok((await syncReflectionsToConnectedObsidian()).synced);
  assert.equal(files.size, count);
  assert.ok(files.get(note).includes("修改后的反思") && files.get(note).endsWith("手写批注"));
  console.log("PASS Obsidian manual and automatic sync, vault paths, attachments, fitness history and edits");
}
check().catch((error) => { console.error(error); process.exitCode = 1; });
