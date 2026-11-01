import { it, expect } from "vitest";
import { Client } from "pg";
import { readdirSync, readFileSync } from "node:fs";
it("upgrades populated questions preserving answers and version history without truncating codes", async () => {
  const target = new URL(process.env.MIGRATION_DATABASE_URL || "");
  if (
    process.env.MAKTABCRM_TEST_DB !== "1" ||
    !["localhost", "127.0.0.1"].includes(target.hostname) ||
    !/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(target.pathname) ||
    target.username !== "maktabcrm_migrator"
  )
    throw Error("Separate LOCAL test database required");
  const db = new Client({ connectionString: target.toString() });
  await db.connect();
  try {
    await db.query(
      "DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app;",
    );
    const path = "apps/api/prisma/migrations/",
      name = "202611010002_exam_studio";
    for (const e of readdirSync(path, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name < name)
      .sort((a, b) => a.name.localeCompare(b.name)))
      await db.query(readFileSync(path + e.name + "/migration.sql", "utf8"));
    const school = "school",
      user = "50000000-0000-4000-8000-000000000001",
      subject = "50000000-0000-4000-8000-000000000002";
    await db.query('INSERT INTO "School"(id) VALUES($1)', [school]);
    // Use defaults for unrelated legacy fields; these values never leave this local test DB.
    await db.query(
      'INSERT INTO "User"(id,"schoolId",login,name,role,"passwordHash") VALUES($1,$2,$3,$4,$5,$6)',
      [
        user,
        school,
        "synthetic_migration",
        "Synthetic migration",
        "DIRECTOR",
        "synthetic-unused-hash",
      ],
    );
    await db.query(
      'INSERT INTO "Subject"(id,"schoolId",code,name) VALUES($1,$2,$3,$4)',
      [subject, school, "SYN_MATH", "Synthetic math"],
    );
    const q = "50000000-0000-4000-8000-000000000003";
    await db.query(
      'INSERT INTO "ExamQuestion"(id,"schoolId","subjectId",grade,topic,difficulty,kind,text,options,answer,"maxPoints",active,"createdById") VALUES($1,$2,$3,5,\'Synthetic\',\'EASY\',\'CHOICE\',\'Synthetic old question\',\'["One","Two"]\',1,5,false,$4)',
      [q, school, subject, user],
    );
    await db.query(readFileSync(path + name + "/migration.sql", "utf8"));
    const row = (
      await db.query(
        'SELECT code,status,version,answer,options FROM "ExamQuestion" WHERE id=$1',
        [q],
      )
    ).rows[0];
    expect(row).toMatchObject({
      status: "ARCHIVED",
      version: 1,
      answer: 1,
      options: ["One", "Two"],
    });
    expect(row.code).toMatch(/^q\d{5}$/);
    await db.query("SELECT setval('exam_question_code_seq',99999,true)");
    const codes = (
      await db.query(
        "SELECT exam_next_question_code() AS code FROM generate_series(1,2)",
      )
    ).rows.map((r) => r.code);
    expect(codes).toEqual(["q100000", "q100001"]);
  } finally {
    await db.end();
  }
});
