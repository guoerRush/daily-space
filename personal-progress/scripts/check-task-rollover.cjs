/* eslint-disable @typescript-eslint/no-require-imports -- Standalone regression check. */
const assert = require("node:assert/strict");
const { loader, MemoryStorage } = require("./check-storage-regressions.cjs");

const storage = new MemoryStorage();
const load = loader({ "@/lib/browser-records": {
  browserRecords: storage, browserRecordKeys: () => [...storage.data.keys()],
} }, { window: new EventTarget(), Event });
const { rollOverPendingTasks } = load("@/lib/plans");
const task = (id, text, done = false) => ({ id, text, priority: id, done });
const key = (date) => "daily-space:plan:" + date;
const write = (date, plan) => storage.setItem(key(date), JSON.stringify(plan));
const read = (date) => JSON.parse(storage.getItem(key(date)));
const source = "2026-12-31";
const target = "2027-01-01";
const yesterday = { tasks: [task(1, "整理论文"), task(2, "已读", true), task(3, " "), task(4, "健身")] };
write(source, yesterday);
write(target, { locked: true, remarks: "已有备注", tasks: [task(1, "提前安排"), task(9, "健身")] });
rollOverPendingTasks(target);
const saved = read(target);
assert.deepEqual(saved.tasks.map((t) => t.text), ["提前安排", "健身", "整理论文"]);
assert.equal(new Set(saved.tasks.map((t) => t.id)).size, 3);
assert.equal(saved.tasks[2].priority, 1);
assert.equal(saved.locked, true);
assert.equal(saved.remarks, "已有备注");
assert.deepEqual(read(source), yesterday);
rollOverPendingTasks(target);
assert.deepEqual(read(target), saved);
write(target, { ...saved, tasks: saved.tasks.filter((t) => t.text !== "整理论文") });
rollOverPendingTasks(target);
assert.equal(read(target).tasks.length, 2);
write(source, { tasks: [...yesterday.tasks, task(5, "稍后同步的事项")] });
rollOverPendingTasks(target);
assert.equal(read(target).tasks.at(-1).text, "稍后同步的事项");
write(source, { tasks: [...yesterday.tasks, task(5, "稍后同步的事项", true)] });
rollOverPendingTasks(target);
assert.equal(read(target).tasks.length, 2);
write(target, { ...read(target), tasks: read(target).tasks.map((t) => ({ ...t, done: t.text === "健身" })) });
rollOverPendingTasks("2027-01-04");
assert.deepEqual(read("2027-01-04").tasks.map((t) => t.text), ["提前安排"]);
write("2027-01-03", { tasks: [task(8, "新同步的计划")] });
rollOverPendingTasks("2027-01-04");
assert.deepEqual(read("2027-01-04").tasks.map((t) => t.text), ["新同步的计划"]);
console.log("PASS pending task rollover: year boundary, locked plans, history, duplicates, deletion, delayed sync and skipped days");
