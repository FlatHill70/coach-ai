import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync, execFile } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, cpSync, existsSync, utimesSync } from "node:fs";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "plugins", "coach", "skills", "coach", "scripts", "coach.mjs");
const TODAY = "2026-10-05";

const newHome = () => mkdtempSync(join(tmpdir(), "coach-test-"));
const env = (home, extra = {}) => ({ ...process.env, COACH_HOME: home, COACH_TODAY: TODAY, COACH_NO_UPDATE_CHECK: "1", COACH_INBOX: "", ...extra });

function run(home, args, extra) {
  const r = spawnSync(process.execPath, [CLI, ...args], { env: env(home, extra), encoding: "utf8" });
  if (r.status !== 0) throw Object.assign(new Error(`coach ${args.join(" ")} failed (${r.status}): ${r.stderr}`), { stderr: r.stderr, status: r.status });
  return JSON.parse(r.stdout);
}

function runError(home, args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { env: env(home), encoding: "utf8" });
  assert.equal(r.status, 2, `expected a user error, got ${r.status}: ${r.stdout}${r.stderr}`);
  return JSON.parse(r.stderr).error;
}

function profile(home, p) {
  run(home, ["init"]);
  run(home, ["profile", "set", ...Object.entries(p).map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : v}`)]);
}

const HEVY_HEADER = '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"';

test("Hevy CSV with localised dates, warm-ups and weekly volume", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 30, height_cm: 180, level: "beginner", language: "es" });
  mkdirSync(join(home, "imports"), { recursive: true });
  const csv = [HEVY_HEADER,
    '"Push","28 sept 2026, 9:15","28 sept 2026, 10:30","","Bench Press (Barbell)",,"",0,"warmup",40,10,,,',
    '"Push","28 sept 2026, 9:15","28 sept 2026, 10:30","","Bench Press (Barbell)",,"",1,"normal",80,8,,,8',
    '"Push","28 sept 2026, 9:15","28 sept 2026, 10:30","","Bench Press (Barbell)",,"",2,"normal",80,7,,,9',
    '"Push","21 Sep 2026, 9:00","21 Sep 2026, 10:00","","Bench Press (Barbell)",,"",0,"normal",77.5,8,,,8',
    '"Push","21 Sep 2026, 9:00","21 Sep 2026, 10:00","","My Weird Machine",,"",1,"normal",30,12,,,',
  ].join("\n");
  writeFileSync(join(home, "imports", "hevy.csv"), csv);
  const info = run(home, ["workouts", "info"]);
  assert.equal(info.workouts, 2);
  assert.equal(info.lastWorkout, "2026-09-28");
  assert.deepEqual(info.unmapped, ["My Weird Machine"]);
  const last = run(home, ["workouts", "last"])[0];
  const bench = last.exercises[0];
  assert.equal(bench.exercise, "Press de banca con barra");
  assert.equal(bench.sets, "80kg×8@8, 80kg×7@9");
  assert.ok(bench.change > 0);
  const summary = run(home, ["workouts", "summary", "--weeks", "2"]);
  assert.equal(summary.volumeByGroup.chest.avgSets, 1.5);
  assert.equal(summary.volumeByGroup.triceps.avgSets, 0.8);
});

test("Strong CSV: semicolons, pounds, warm-up markers and rest timers", () => {
  const home = newHome();
  profile(home, { units: "lb", strong_unit: "lb", sex: "female", age: 34, height_cm: 165 });
  mkdirSync(join(home, "imports"), { recursive: true });
  writeFileSync(join(home, "imports", "strong.csv"), [
    "Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE",
    "2026-09-30 18:00:00;Legs;1h 5m;Squat (Barbell);W;95;5;0;0;;;",
    "2026-09-30 18:00:00;Legs;1h 5m;Squat (Barbell);1;135;5;0;0;;;8",
    "2026-09-30 18:00:00;Legs;1h 5m;Squat (Barbell);2;135;5;0;0;;;8,5",
    "2026-09-30 18:00:00;Legs;1h 5m;Rest Timer;Rest Timer;0;0;0;90;;;",
    "2026-09-30 18:00:00;Legs;1h 5m;Leg Press;1;270;10;0;0;;;",
    "2026-09-30 18:00:00;Legs;1h 5m;Bulgarian Split Squat;1;40;8;0;0;;;",
  ].join("\n"));
  const last = run(home, ["workouts", "last"])[0];
  assert.equal(last.minutes, 65);
  assert.equal(last.exercises.length, 3);
  assert.equal(last.exercises[0].sets, "135lb×5@8, 135lb×5@8.5");
  assert.deepEqual(run(home, ["workouts", "info"]).unmapped, [], "names without the equipment suffix map to the catalogue");
  assert.equal(run(home, ["workouts", "exercise", "squat"]).logged, "Squat (Barbell)", "an exact base name wins over partial matches");
});

test("chat logging of sets, reps-only and timed sets", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 22, height_cm: 175 });
  run(home, ["workouts", "log", "--exercise", "Pull Up", "--sets", "8,7,6@9", "--title", "Pull", "--date", "2026-10-04"]);
  run(home, ["workouts", "log", "--exercise", "Plank", "--sets", "45s,1:00", "--title", "Pull", "--date", "2026-10-04"]);
  run(home, ["workouts", "log", "--exercise", "Bent Over Row (Barbell)", "--sets", "135lbx8, 60kgx8", "--warmup", "40x10", "--title", "Pull", "--date", "2026-10-04"]);
  const last = run(home, ["workouts", "last"])[0];
  assert.equal(last.exercises.length, 3);
  const row = last.exercises.find((e) => e.logged === "Bent Over Row (Barbell)");
  assert.equal(row.sets, "61.24kg×8, 60kg×8");
  const plank = last.exercises.find((e) => e.logged === "Plank");
  assert.equal(plank.sets, "45s, 60s");
  assert.match(runError(home, ["workouts", "log", "--exercise", "X", "--sets", "eight"]), /Could not read set/);
});

test("Hevy workouts copied by hand give way to the export; latest reports every source", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 19, height_cm: 163, language: "es" });
  run(home, ["workouts", "log", "--exercise", "Bench Press (Barbell)", "--sets", "60x8,60x8", "--title", "Push", "--date", "2026-10-01", "--source", "hevy"]);
  run(home, ["workouts", "log", "--exercise", "Squat (Barbell)", "--sets", "80x5", "--title", "Legs", "--date", "2026-10-03", "--source", "hevy"]);
  run(home, ["workouts", "log", "--exercise", "Plank", "--sets", "45s", "--title", "Core", "--date", "2026-10-01"]);
  let latest = run(home, ["latest"]);
  assert.equal(latest.workouts.last.date, "2026-10-03");
  assert.equal(latest.workouts.last.from, "hevy_by_hand");
  assert.deepEqual(latest.workouts.last.exercises, ["Sentadilla con barra"]);

  mkdirSync(join(home, "imports"), { recursive: true });
  writeFileSync(join(home, "imports", "hevy.csv"), [HEVY_HEADER,
    '"Push","1 Oct 2026, 18:00","1 Oct 2026, 19:00","","Bench Press (Barbell)",,"",0,"normal",60,8,,,',
    '"Push","1 Oct 2026, 18:00","1 Oct 2026, 19:00","","Bench Press (Barbell)",,"",1,"normal",60,8,,,',
  ].join("\n"));
  const info = run(home, ["workouts", "info"]);
  assert.equal(info.workouts, 3, "the hand copy of 1 Oct is replaced by the export; the 3 Oct copy and the extra core session stay");
  assert.deepEqual(info.duplicatesSkipped.map((d) => d.date), ["2026-10-01"]);
  assert.equal(run(home, ["workouts", "summary", "--weeks", "1"]).volumeByGroup.chest.avgSets, 2, "the 2 export sets count once, not twice with the hand copy");
  const again = run(home, ["workouts", "log", "--exercise", "Bench Press (Barbell)", "--sets", "60x8", "--date", "2026-10-01", "--source", "hevy"]);
  assert.equal(again.logged, 0, "a day already in the export is not copied again");
  assert.match(runError(home, ["workouts", "log", "--exercise", "Plank", "--sets", "30s", "--source", "strava"]), /--source only accepts hevy/);

  run(home, ["body", "log", "--weight", "54.6", "--date", "2026-09-29"]);
  run(home, ["nutrition", "log", "--kcal", "650", "--protein", "40", "--date", "2026-10-04"]);
  latest = run(home, ["latest"]);
  assert.equal(latest.workouts.last.date, "2026-10-03");
  assert.equal(latest.workouts.imports[0].lastWorkoutInFile, "2026-10-01");
  assert.deepEqual(latest.body.weight, { date: "2026-09-29", daysAgo: 6, kg: 54.6, source: "log" });
  assert.equal(latest.food.kcal, 650);
  assert.deepEqual(latest.stale.map((s) => s.area), ["weight"]);
});

test("custom exercises are saved, validated and counted", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 25, height_cm: 180 });
  assert.match(runError(home, ["exercises", "add", "Hip Thing", "--primary", "butt"]), /Unknown muscle group/);
  const added = run(home, ["exercises", "add", "Hip Thing", "--primary", "glutes", "--secondary", "hamstrings", "--es", "Cosa de cadera"]);
  assert.equal(added.entry.name.es, "Cosa de cadera");
  run(home, ["workouts", "log", "--exercise", "Hip Thing", "--sets", "100x10,100x10", "--date", "2026-09-30"]);
  const s = run(home, ["workouts", "summary", "--weeks", "1"]);
  assert.equal(s.unmapped.length, 0);
  assert.ok(run(home, ["exercises", "find", "cadera"]).matches.some((m) => m.key === "Hip Thing"));
});

test("iOS Shortcut file: English and Spanish kinds, fractions and kJ", () => {
  const home = newHome();
  const inbox = join(home, "inbox");
  mkdirSync(inbox);
  writeFileSync(join(inbox, "coach_health.txt"), [
    "weight;2026-10-01T07:10:00+02:00;72,4;kg",
    "peso;2026-10-02T07:10:00+02:00;160;lb",
    "bodyfat;2026-10-01T07:10:00+02:00;0.18;%",
    "kcal;2026-10-01T13:00:00+02:00;2092;kJ",
    "protein;2026-10-01T13:00:00+02:00;40;g",
    "garbage line",
  ].join("\n"));
  profile(home, { sex: "male", age: 30, height_cm: 180, inbox });
  const info = run(home, ["body", "info"]);
  assert.equal(info.rowsByKind.weight, 2);
  assert.deepEqual(info.shortcut.unreadLines, ["garbage line"]);
  const w = run(home, ["body", "weight", "--days", "14"]);
  assert.equal(w.weighIns[1].value, 72.57);
  assert.equal(w.composition.bodyfatPct[0].pct, 18);
  const food = run(home, ["nutrition", "days", "--days", "14"]);
  assert.equal(food.perDay[0].kcal, 500);
});

test("Health Connect export is read through node:sqlite", async (t) => {
  let DatabaseSync;
  try { ({ DatabaseSync } = await import("node:sqlite")); } catch { t.skip("node:sqlite not available"); return; }
  const home = newHome();
  mkdirSync(join(home, "imports"), { recursive: true });
  const db = new DatabaseSync(join(home, "imports", "health_connect.db"));
  db.exec("CREATE TABLE weight_record_table (row_id INTEGER PRIMARY KEY, time INTEGER, zone_offset INTEGER, weight REAL)");
  db.exec("CREATE TABLE nutrition_record_table (row_id INTEGER PRIMARY KEY, start_time INTEGER, end_time INTEGER, energy REAL, protein REAL)");
  const t1 = new Date("2026-10-03T07:00:00").getTime();
  db.prepare("INSERT INTO weight_record_table (time, zone_offset, weight) VALUES (?, 7200, ?)").run(t1, 71800);
  db.prepare("INSERT INTO nutrition_record_table (start_time, end_time, energy, protein) VALUES (?, ?, ?, ?)").run(t1 + 6 * 3600000, t1 + 6 * 3600000, 650000, 42);
  db.close();
  profile(home, { sex: "female", age: 40, height_cm: 168 });
  const w = run(home, ["body", "weight"]);
  assert.equal(w.lastWeighIn.value, 71.8);
  const food = run(home, ["nutrition", "days"]);
  assert.equal(food.perDay[0].kcal, 650);
  assert.equal(food.perDay[0].protein_g, 42);
});

test("nutrition safety rules: teens, low BMI and deficit caps", () => {
  const teen = newHome();
  profile(teen, { sex: "male", birth_date: "2010-06-01", height_cm: 172, weight_kg: 60, goal: "fat_loss", level: "novice", training_days: 3 });
  const t = run(teen, ["nutrition", "targets"]);
  assert.equal(t.age, 16);
  assert.equal(t.goal, "maintenance");
  assert.ok(t.calories.target >= t.maintenance.used - 10);
  assert.ok(t.flags.some((f) => /adolescent/.test(f)));
  assert.deepEqual(t.macros.protein_g, [84, 120]);

  const thin = newHome();
  profile(thin, { sex: "female", age: 25, height_cm: 170, weight_kg: 50, goal: "fat_loss" });
  const th = run(thin, ["nutrition", "targets"]);
  assert.equal(th.goal, "maintenance");

  const big = newHome();
  profile(big, { sex: "male", age: 45, height_cm: 175, weight_kg: 130, goal: "fat_loss", level: "novice", rate_pct_per_week: -2 });
  const b = run(big, ["nutrition", "targets"]);
  assert.ok(b.calories.target >= Math.round(b.maintenance.used * 0.75) - 10);
  assert.ok(b.flags.some((f) => /capped/.test(f)));
  assert.ok(b.macros.protein_g[1] < 2.4 * 130);
});

test("body bmi: BMI class and body type from the last weigh-in and body fat", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 30, height_cm: 180, weight_kg: 90, language: "es" });
  const noFat = run(home, ["body", "bmi"]);
  assert.equal(noFat.bmi, 27.8);
  assert.equal(noFat.bmiClass.code, "overweight");
  assert.equal(noFat.bodyType, null);
  assert.equal(noFat.inputs.weightFrom, "profile");
  assert.deepEqual(noFat.healthyWeight, { min: 59.9, max: 80.7, unit: "kg" });

  run(home, ["body", "log", "--weight", "88", "--bodyfat", "14", "--date", "2026-10-04"]);
  const athlete = run(home, ["body", "bmi"]);
  assert.equal(athlete.inputs.weightFrom, "weigh-in 2026-10-04");
  assert.equal(athlete.bodyfat.band, "healthy");
  assert.equal(athlete.bodyType.code, "athletic");
  assert.equal(athlete.label.bodyType, "Atlético");

  const cases = [
    [["--weight", "70", "--bodyfat", "28"], "hidden_obese"],
    [["--weight", "70", "--bodyfat", "15"], "fit"],
    [["--weight", "70", "--bodyfat", "6"], "thin_muscular"],
    [["--weight", "95", "--bodyfat", "6"], "muscular"],
    [["--weight", "88", "--bodyfat", "26"], "overweight"],
    [["--weight", "110", "--bodyfat", "30"], "obese"],
    [["--weight", "58", "--bodyfat", "12"], "underweight"],
    [["--weight", "58", "--bodyfat", "6"], "thin"],
    [["--weight", "52", "--bodyfat", "6"], "thinness"],
    [["--weight", "60", "--bodyfat", "30", "--sex", "female", "--height", "165"], "fit"],
    [["--weight", "60", "--bodyfat", "30", "--sex", "male", "--height", "165"], "hidden_obese"],
    [["--weight", "75", "--bodyfat", "21", "--age", "55"], "fit"],
  ];
  for (const [args, code] of cases) assert.equal(run(home, ["body", "bmi", ...args]).bodyType.code, code, args.join(" "));
  assert.ok(run(home, ["body", "bmi", "--weight", "52"]).flags.some((f) => /below 17/.test(f)));

  const teen = newHome();
  profile(teen, { sex: "female", birth_date: "2011-03-01", height_cm: 160, weight_kg: 50 });
  const t = run(teen, ["body", "bmi", "--bodyfat", "25"]);
  assert.equal(t.bmiClass, null);
  assert.equal(t.bodyType, null);
  assert.ok(t.flags.some((f) => /under 18/.test(f)));

  assert.match(runError(newHome(), ["body", "bmi"]), /Missing weight, height_cm/);
});

test("nutrition remaining: what is left of today's targets, from the log or from the chat", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 25, height_cm: 178, weight_kg: 75, goal: "muscle_gain", level: "beginner", training_days: 4 });
  const t = run(home, ["nutrition", "targets"]);

  const empty = run(home, ["nutrition", "remaining"]);
  assert.equal(empty.source, "nothing logged");
  assert.equal(empty.remaining.kcal, t.calories.target);

  run(home, ["nutrition", "log", "--kcal", "900", "--protein", "50", "--carbs", "100", "--fat", "30"]);
  run(home, ["nutrition", "log", "--kcal", "700", "--protein", "40", "--carbs", "80", "--fat", "20", "--date", "2026-10-04"]);
  const logged = run(home, ["nutrition", "remaining", "--meals-left", "2"]);
  assert.equal(logged.source, "food log");
  assert.equal(logged.eaten.kcal, 900);
  assert.equal(logged.remaining.kcal, t.calories.target - 900);
  assert.deepEqual(logged.remaining.protein_g, t.macros.protein_g.map((p) => p - 50));
  assert.equal(logged.nextMeal.kcal, Math.round((t.calories.target - 900) / 2));

  const told = run(home, ["nutrition", "remaining", "--kcal", "1800", "--protein", "130"]);
  assert.equal(told.source, "told in chat");
  assert.equal(told.eaten.carbs, null);
  assert.equal(told.remaining.carbs_g, null);
  assert.ok(told.flags.some((f) => /protein minimum already reached/.test(f)));

  const over = run(home, ["nutrition", "remaining", "--kcal", "4000", "--protein", "60"]);
  assert.equal(over.remaining.kcal, 0);
  assert.ok(over.flags.some((f) => /never suggest skipping/.test(f)));
});

test("demo dataset: status, weak points, goals and adaptive TDEE", () => {
  const home = newHome();
  execFileSync(process.execPath, [join(ROOT, "examples", "demo", "generate.mjs")], { env: env(home) });
  const status = run(home, ["status"]);
  assert.equal(status.profile.name, "Alex");
  assert.equal(status.workouts.daysSince, 2);
  const balance = run(home, ["workouts", "balance"]);
  assert.equal(balance.candidates[0].group, "side_delts");
  const stalled = run(home, ["workouts", "stalled"]).stalled.map((s) => s.logged);
  assert.ok(stalled.includes("Romanian Deadlift (Barbell)"));
  const goals = run(home, ["goals", "progress"]).goals;
  assert.equal(goals.length, 3);
  assert.ok(goals.every((g) => g.movingTheRightWay));
  const tdee = run(home, ["nutrition", "tdee"]);
  assert.equal(tdee.confidence, "high");
  assert.ok(tdee.tdee > 2000 && tdee.tdee < 3000);
});

test("sync picks the newest Hevy and Strong exports from the inbox by header", () => {
  const home = newHome();
  const inbox = join(home, "drop");
  mkdirSync(inbox);
  writeFileSync(join(inbox, "workout_data.csv"), `${HEVY_HEADER}\n"A","1 Oct 2026, 10:00","1 Oct 2026, 11:00","","Squat (Barbell)",,"",0,"normal",100,5,,,\n`);
  writeFileSync(join(inbox, "strong_export.csv"), "Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n2026-10-02 10:00:00,B,45m,Deadlift (Barbell),1,140,3,0,0,,,\n");
  writeFileSync(join(inbox, "notes.csv"), "a,b\n1,2\n");
  profile(home, { sex: "male", age: 30, height_cm: 180, inbox });
  const s = run(home, ["sync"]);
  assert.equal(s.hevy.status, "imported");
  assert.equal(s.strong.status, "imported");
  assert.equal(run(home, ["sync"]).hevy.status, "up_to_date");
  assert.equal(run(home, ["workouts", "info"]).workouts, 2);
});

test("sync --from a folder takes the newest export; profile review compares the profile with the data", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 19, height_cm: 163, weight_kg: 80, training_days: 2, training_weekdays: ["mon", "wed"], avoid_exercises: ["Butterfly (Pec Deck)"], language: "es" });
  const downloads = join(home, "Downloads");
  mkdirSync(downloads);
  const old = join(downloads, "workouts.csv"), recent = join(downloads, "workouts (1).csv");
  writeFileSync(old, `${HEVY_HEADER}
"Old","1 Sep 2026, 10:00","1 Sep 2026, 11:00","","Squat (Barbell)",,"",0,"normal",100,5,,,
`);
  utimesSync(old, new Date("2026-09-01"), new Date("2026-09-01"));
  writeFileSync(recent, [HEVY_HEADER,
    ...["14 Sep", "21 Sep", "28 Sep", "17 Sep", "24 Sep", "1 Oct"].map((d) => `"Push","${d} 2026, 18:00","${d} 2026, 19:00","","Bench Press (Barbell)",,"",0,"normal",60,8,,,`),
    '"Push","1 Oct 2026, 18:00","1 Oct 2026, 19:00","","Butterfly (Pec Deck)",,"",1,"normal",30,12,,,',
  ].join("\n"));
  assert.equal(run(home, ["sync", "--from", downloads]).hevy.from, recent);
  assert.match(runError(home, ["sync", "--from", join(home, "nope")]), /Not found/);
  run(home, ["body", "log", "--weight", "78", "--date", "2026-10-04"]);
  const review = run(home, ["profile", "review"]);
  const by = Object.fromEntries(review.mismatches.map((m) => [m.field, m]));
  assert.equal(review.last28Days.sessions, 6);
  assert.equal(by.weight_kg.set, "weight_kg=78");
  assert.equal(by.training_days, undefined, "2 sessions a week, as planned");
  assert.deepEqual(by.training_weekdays.trainedButNotPlanned, ["thu"]);
  assert.deepEqual(by.training_weekdays.plannedButNotTrained, ["wed"]);
  assert.deepEqual(by.avoid_exercises.data, [{ exercise: "Contractor de pecho (pec deck)", lastDone: "2026-10-01" }]);
});

function zipStore(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), data = Buffer.from(f.data), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(name.length, 28); entry.writeUInt32LE(offset, 42);
    parts.push(local, name, data);
    central.push(entry, name);
    offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

test("update --install replaces a manual install with the verified release zip", async () => {
  const zip = zipStore([
    { name: "coach/SKILL.md", data: "---\nname: coach\nmetadata:\n  version: 9.9.9\n---\n" },
    { name: "coach/scripts/marker.txt", data: "new" },
  ]);
  let sums = `${createHash("sha256").update(zip).digest("hex")}  coach-skill.zip
`;
  const server = createServer((req, res) => {
    if (req.url.endsWith("/releases/latest")) return res.end(JSON.stringify({ tag_name: "v9.9.9" }));
    if (req.url.endsWith("/v9.9.9/coach-skill.zip")) return res.end(zip);
    if (req.url.endsWith("/v9.9.9/SHA256SUMS.txt")) return res.end(sums);
    res.statusCode = 404; res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const call = (cli, home) => new Promise((resolve, reject) => execFile(process.execPath, [cli, "update", "--install"], { env: { ...env(home), COACH_NO_UPDATE_CHECK: "", COACH_GITHUB_API: url, COACH_GITHUB: url } }, (e, out, err) => (e ? reject(new Error(err || e.message)) : resolve(JSON.parse(out)))));
  try {
    const skill = join(newHome(), "skills", "coach");
    cpSync(join(ROOT, "plugins", "coach", "skills", "coach"), skill, { recursive: true });
    const cli = join(skill, "scripts", "coach.mjs");
    assert.equal((await call(CLI, newHome())).reason, "dev_checkout", "the repo copy is never replaced");

    sums = sums.replace(/^./, (c) => (c === "0" ? "1" : "0"));
    await assert.rejects(call(cli, newHome()), /Checksum mismatch/);
    assert.ok(!existsSync(join(skill, "scripts", "marker.txt")), "nothing installed on a bad checksum");

    sums = `${createHash("sha256").update(zip).digest("hex")}  coach-skill.zip
`;
    const done = await call(cli, newHome());
    assert.equal(done.installed, true);
    assert.equal(done.to, "9.9.9");
    assert.equal(readFileSync(join(skill, "scripts", "marker.txt"), "utf8"), "new");
    assert.ok(existsSync(join(`${skill}.previous`, "scripts", "coach.mjs")), "the previous version is kept");
  } finally {
    server.close();
  }
});

test("recipe catalogue: valid entries, filters by method, dislikes, allergies and recent history, custom recipes", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 25, height_cm: 175, language: "es" });
  const list = run(home, ["recipes", "list"]);
  assert.deepEqual(list.invalid, []);
  assert.ok(list.base >= 100, `catalogue has ${list.base} recipes`);

  const air = run(home, ["recipes", "find", "--method", "airfryer", "--limit", "50"]);
  assert.ok(air.recipes.length > 10);
  assert.ok(air.recipes.every((r) => r.methods.includes("airfryer")));
  const lean = run(home, ["recipes", "find", "--min-protein", "35", "--max-kcal", "700", "--limit", "50"]);
  assert.ok(lean.recipes.every((r) => r.perServing.protein >= 35 && r.perServing.kcal <= 700));

  const withEgg = run(home, ["recipes", "find", "--q", "huevo", "--limit", "200"]).matches;
  assert.ok(withEgg > 0);
  run(home, ["profile", "set", 'nutrition.allergies=["huevo"]', 'nutrition.dislikes=["atún"]']);
  const safe = run(home, ["recipes", "find", "--limit", "200"]);
  for (const r of safe.recipes) {
    const full = run(home, ["recipes", "show", r.id]);
    const text = JSON.stringify(full.ingredients).toLowerCase();
    assert.ok(!text.includes("atún") && !(full.allergens ?? []).includes("huevo"), `${r.id} breaks a dislike or allergy`);
  }

  const first = air.recipes[0];
  writeFileSync(join(home, "recipes.md"), `# Historial\n\n## 2026-10-01 · ${first.title}\n- x\n`);
  const again = run(home, ["recipes", "find", "--method", "airfryer", "--limit", "200"]);
  assert.ok(!again.recipes.some((r) => r.id === first.id), "a recipe from the recent history is not offered again");

  const mine = { id: "mi-tortilla", title: "Mi tortilla", methods: ["pan"], main: ["huevo"], ingredients: [{ item: "huevo", g: 120 }], steps: ["Batir y cuajar."], servings: 1, minutes: 10, perServing: { kcal: 180, protein: 14, carbs: 1, fat: 13 } };
  writeFileSync(join(home, "mine.json"), JSON.stringify([mine, { id: "Bad Id", title: "x" }]));
  const added = run(home, ["recipes", "add", "--file", join(home, "mine.json")]);
  assert.deepEqual(added.saved, ["mi-tortilla"]);
  assert.equal(added.rejected[0].id, "Bad Id");
  assert.equal(run(home, ["recipes", "show", "mi-tortilla"]).custom, true);
});

test("recipe catalogue: size, moments and nutrition that adds up from the ingredients", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 25, height_cm: 175, language: "es" });
  const list = run(home, ["recipes", "list"]);
  assert.ok(list.base >= 300, `catalogue has ${list.base} recipes`);
  assert.ok(list.combinations > 5000, `the builder offers ${list.combinations} combinations`);
  for (const [moment, n] of Object.entries(list.moments)) assert.ok(n >= 10, `${moment} has ${n} recipes`);

  const check = run(home, ["recipes", "check"]);
  assert.deepEqual(check.invalid, []);
  assert.ok(check.offNutrition.length <= check.recipes * 0.06, `${check.offNutrition.length} recipes with nutrition far from their ingredients: ${check.offNutrition.map((r) => r.id).join(", ")}`);

  const post = run(home, ["recipes", "find", "--moment", "post-entreno", "--limit", "400"]);
  assert.ok(post.recipes.length >= 60);
  assert.ok(post.recipes.every((r) => r.moments.includes("post-entreno")));
  assert.equal(run(home, ["recipes", "find", "--moment", "almuerzo", "--limit", "5"]).recipes.every((r) => r.moments.includes("media-mañana")), true);
  assert.match(runError(home, ["recipes", "find", "--moment", "brunchito"]), /Unknown moment/);
  const dense = run(home, ["recipes", "find", "--sort", "density", "--limit", "5"]).recipes;
  const ratio = (r) => r.perServing.protein / r.perServing.kcal;
  assert.ok(ratio(dense[0]) >= ratio(dense[4]));
});

test("recipes adapt to diets, group dislikes, targets and servings", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 25, height_cm: 175, language: "es" });
  const all = run(home, ["recipes", "find", "--limit", "500"]).matches;

  run(home, ["profile", "set", 'nutrition.dislikes=["verduras"]']);
  const noVeg = run(home, ["recipes", "find", "--limit", "500"]);
  assert.ok(noVeg.matches < all && noVeg.matches > 80, `${noVeg.matches} of ${all} recipes survive a dislike of vegetables`);
  const VEG = /pimiento|cebolla|calabac|berenjena|espinaca|brocoli|brócoli|lechuga|zanahoria|champi/i;
  assert.ok(noVeg.recipes.every((r) => !r.main.some((m) => VEG.test(m))), "no dish built on a vegetable");
  const garnish = noVeg.recipes.find((r) => r.remove?.length);
  assert.ok(garnish, "recipes with a vegetable garnish are kept, with the garnish listed to leave out");
  const adapted = run(home, ["recipes", "adapt", garnish.id, "--without", garnish.remove.join(",")]);
  assert.ok(adapted.perServing.kcal <= garnish.perServing.kcal);
  assert.ok(!adapted.ingredients.some((i) => garnish.remove.includes(i.item)));

  run(home, ["profile", "set", "nutrition.dislikes=[]", "nutrition.diet=vegan"]);
  const vegan = run(home, ["recipes", "find", "--limit", "500"]);
  assert.ok(vegan.recipes.length >= 10);
  for (const r of vegan.recipes) {
    const full = run(home, ["recipes", "show", r.id]);
    assert.ok(!full.allergens.some((a) => ["huevo", "lácteos", "pescado", "marisco", "moluscos"].includes(a)), `${r.id} is not vegan`);
    assert.ok(!/pollo|ternera|cerdo|jam[oó]n|at[uú]n|huevo|queso|leche semi|miel/i.test(JSON.stringify(full.ingredients)) || full.tags.includes("vegana"), `${r.id} has animal ingredients`);
  }
  run(home, ["profile", "set", "nutrition.diet=null"]);

  const base = run(home, ["recipes", "show", "fajitas-pollo-freidora-tortillas"]);
  const one = run(home, ["recipes", "adapt", base.id, "--servings", "1"]);
  assert.equal(one.servings, 1);
  assert.equal(one.perServing.kcal, base.perServing.kcal);
  assert.equal(one.ingredients[0].g, base.ingredients[0].g / 2);
  const more = run(home, ["recipes", "adapt", base.id, "--protein", String(base.perServing.protein + 15)]);
  assert.ok(more.perServing.protein >= base.perServing.protein + 14);
  const light = run(home, ["recipes", "adapt", base.id, "--kcal", "500"]);
  assert.ok(Math.abs(light.perServing.kcal - 500) <= 10);
  const swapped = run(home, ["recipes", "adapt", base.id, "--swap", "tortillas=arroz", "--without", "soja"]);
  assert.ok(swapped.ingredients.some((i) => i.item === "arroz"));
  assert.ok(!swapped.ingredients.some((i) => /soja/.test(i.item)));
  assert.ok(Math.abs(swapped.perServing.kcal - base.perServing.kcal) < base.perServing.kcal * 0.08, "a swap without grams keeps the calories");
});

test("recipes compose builds new recipes on a calorie and protein target", () => {
  const home = newHome();
  profile(home, { sex: "male", age: 25, height_cm: 175, language: "es" });
  const out = run(home, ["recipes", "compose", "--moment", "cena", "--method", "airfryer", "--kcal", "700", "--protein", "45", "--max-minutes", "20", "--limit", "6"]);
  assert.equal(out.recipes.length, 6);
  assert.ok(out.matches > 50);
  assert.ok(new Set(out.recipes.map((r) => r.title)).size === 6);
  for (const r of out.recipes) {
    assert.ok(Math.abs(r.perServing.kcal - 700) <= 84 && r.perServing.protein >= 39, `${r.title}: ${JSON.stringify(r.perServing)}`);
    assert.ok(r.minutes <= 20 && r.methods.every((m) => m === "airfryer" || m === "none"));
    const full = run(home, ["recipes", "show", r.id, "--kcal", "700", "--protein", "45"]);
    assert.equal(full.title, r.title);
    assert.deepEqual(full.perServing, r.perServing);
    assert.ok(full.steps.length >= 2 && full.ingredients.every((i) => i.g > 0 && i.household));
    const p = full.perServing;
    assert.ok(Math.abs(4 * p.protein + 4 * p.carbs + 9 * p.fat - p.kcal) <= p.kcal * 0.1);
  }
  assert.deepEqual(run(home, ["recipes", "compose", "--moment", "cena", "--limit", "4"]).recipes, run(home, ["recipes", "compose", "--moment", "cena", "--limit", "4"]).recipes, "same day, same options");

  run(home, ["profile", "set", 'nutrition.allergies=["gluten"]', 'nutrition.dislikes=["verduras"]']);
  const safe = run(home, ["recipes", "compose", "--moment", "comida", "--limit", "8"]);
  assert.ok(safe.recipes.length >= 4);
  for (const r of safe.recipes) {
    const full = run(home, ["recipes", "show", r.id]);
    assert.ok(!full.allergens.includes("gluten"), `${r.title} has gluten`);
    assert.ok(!/pimiento|cebolla|lechuga|tomate(?! frito)|champi/i.test(JSON.stringify(full.ingredients)), `${r.title} has vegetables`);
  }
  run(home, ["profile", "set", "nutrition.allergies=[]", "nutrition.dislikes=[]"]);
  const breakfast = run(home, ["recipes", "compose", "--moment", "desayuno", "--with", "avena,yogur", "--limit", "4"]);
  assert.ok(breakfast.recipes.every((r) => r.moments.includes("desayuno")));
  assert.ok(breakfast.recipes[0].missingMain === 0);
  assert.match(runError(home, ["recipes", "compose", "--format", "paella"]), /Unknown format/);
});

test("recipes import reads TikTok captions and subtitles, and schema.org recipes, without downloading video", async () => {
  const item = { desc: "Pollo crujiente 🍗 Ingredientes: 200 g de pollo, 1 huevo, pan rallado. Freidora 200 ºC 12 minutos", author: { uniqueId: "cocinera", nickname: "Cocinera" }, video: { duration: 40, subtitleInfos: [{ LanguageCodeName: "eng-US", Format: "webvtt", Source: "ASR", Url: "" }, { LanguageCodeName: "spa-ES", Format: "webvtt", Source: "ASR", Url: "" }] } };
  const server = createServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    if (req.url === "/@cocinera/video/1") {
      item.video.subtitleInfos[1].Url = `${base}/sub.vtt`;
      return res.end(`<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { "webapp.video-detail": { itemInfo: { itemStruct: item } } } })}</script></html>`);
    }
    if (req.url === "/sub.vtt") return res.end("WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nPrimero sazona el pollo\n\n00:00:02.000 --> 00:00:04.000\nPrimero sazona el pollo\n\n00:00:04.000 --> 00:00:06.000\ny a la freidora 12 minutos\n");
    if (req.url === "/blog") return res.end(`<html><head><meta property="og:title" content="Lentejas"><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Recipe","name":"Lentejas","recipeIngredient":["200 g lentejas"],"recipeInstructions":[{"@type":"HowToStep","text":"Cocer 20 min"}]}]}</script></head></html>`);
    res.statusCode = 404; res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (...a) => new Promise((resolve, reject) => execFile(process.execPath, [CLI, "recipes", "import", ...a], { env: env(newHome()) }, (e, out, err) => (e ? reject(new Error(err || e.message)) : resolve(JSON.parse(out)))));
  try {
    const tt = await call(`${base}/@cocinera/video/1`);
    assert.equal(tt.platform, "tiktok");
    assert.equal(tt.creator, "@cocinera");
    assert.equal(tt.subtitleLanguage, "spa-ES");
    assert.equal(tt.transcript, "Primero sazona el pollo y a la freidora 12 minutos");
    assert.equal(tt.hasRecipeText, true);
    const blog = await call(`${base}/blog`);
    assert.equal(blog.platform, "web");
    assert.deepEqual(blog.recipe.steps, ["Cocer 20 min"]);
    const both = await call(`${base}/blog`, `${base}/missing`);
    assert.equal(both.pages, 2);
    assert.equal(both.ok, 1);
  } finally {
    server.close();
  }
});

test("SKILL.md frontmatter and manifests stay consistent", () => {
  const skill = readFileSync(join(ROOT, "plugins", "coach", "skills", "coach", "SKILL.md"), "utf8");
  const fm = skill.match(/^---\n([\s\S]*?)\n---/)[1];
  const description = fm.match(/^description: (.*)$/m)[1];
  assert.ok(description.length <= 1536, `description is ${description.length} chars`);
  const skillVersion = fm.match(/version: ([\d.]+)/)[1];
  const plugin = JSON.parse(readFileSync(join(ROOT, "plugins", "coach", ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(plugin.version, skillVersion);
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, skillVersion);
  for (const ref of skill.matchAll(/references\/([\w-]+\.md)/g)) readFileSync(join(ROOT, "plugins", "coach", "skills", "coach", "references", ref[1]));
});
