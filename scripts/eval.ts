import fs from "node:fs";
import path from "node:path";
import { getRepo } from "../lib/repo";

interface TeacherRow {
  student: string; // roll_no or name
  question: number;
  marks: number;
}

function parseCsv(csvPath: string): TeacherRow[] {
  const raw = fs.readFileSync(csvPath, "utf8");
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: TeacherRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i]?.split(",").map((p) => p.trim()) ?? [];
    if (parts.length < 3) continue;
    const student = parts[0] ?? "";
    const question = Number(parts[1]);
    const marks = Number(parts[2]);
    if (!student || !Number.isFinite(question) || !Number.isFinite(marks)) continue;
    rows.push({ student, question, marks });
  }
  return rows;
}

async function main() {
  const csvPath = process.argv[2] ?? path.join(process.cwd(), "teacher_marks.csv");
  if (!fs.existsSync(csvPath)) {
    console.error(
      `CSV not found at ${csvPath}.\nExpected format:\nstudent,question,marks\n24CS01,1,4.5`,
    );
    process.exit(1);
  }

  const teacherRows = parseCsv(csvPath);
  const repo = getRepo();
  const exams = await repo.listExams();
  if (exams.length === 0) {
    console.error("No exams found in repository.");
    process.exit(1);
  }

  const targetExamId = process.argv[3] ?? exams[0]!.id;
  const exam = await repo.getExam(targetExamId);
  if (!exam) {
    console.error(`Exam not found: ${targetExamId}`);
    process.exit(1);
  }

  const [students, answers] = await Promise.all([
    repo.listStudents(exam.id),
    repo.listAnswersByExam(exam.id),
  ]);

  const qByNum = new Map(exam.questions.map((q) => [q.number, q]));
  const sByKey = new Map<string, string>();
  for (const s of students) {
    sByKey.set(s.roll_no.toLowerCase(), s.id);
    sByKey.set(s.name.toLowerCase(), s.id);
  }

  let matched = 0;
  let absErrorSum = 0;
  let withinHalf = 0;
  let bigDisagree = 0;
  let bigDisagreeFlagged = 0;
  let teacherEdited = 0;

  for (const row of teacherRows) {
    const studentId = sByKey.get(row.student.toLowerCase());
    const q = qByNum.get(row.question);
    if (!studentId || !q) continue;

    const ans = answers.find(
      (a) => a.student_id === studentId && a.question_id === q.id,
    );
    if (!ans || ans.marks_ai === null) continue;

    matched += 1;
    const diff = Math.abs(ans.marks_ai - row.marks);
    absErrorSum += diff;
    if (diff <= 0.5) withinHalf += 1;

    if (diff >= 1) {
      bigDisagree += 1;
      if (ans.flags.length > 0) bigDisagreeFlagged += 1;
    }

    if (ans.marks_final !== null && ans.marks_final !== ans.marks_ai) {
      teacherEdited += 1;
    }
  }

  if (matched === 0) {
    console.error("No CSV rows matched answers in the selected exam.");
    process.exit(1);
  }

  const mae = absErrorSum / matched;
  const pctWithinHalf = (withinHalf / matched) * 100;
  const flagRecall = bigDisagree > 0 ? (bigDisagreeFlagged / bigDisagree) * 100 : 100;
  const editRate = (teacherEdited / matched) * 100;

  console.log(`\nParakh Evaluation — ${exam.title} (${repo.mode})`);
  console.log("| Metric | Value |");
  console.log("|---|---|");
  console.log(`| Answers compared | ${matched} |`);
  console.log(`| Mean absolute difference (MAE) | ${mae.toFixed(2)} marks |`);
  console.log(`| Within 0.5 mark of teacher | ${pctWithinHalf.toFixed(1)}% |`);
  console.log(
    `| Flag recall (diff ≥ 1.0 mark) | ${flagRecall.toFixed(1)}% (${bigDisagreeFlagged}/${bigDisagree}) |`,
  );
  console.log(`| Teacher edit rate | ${editRate.toFixed(1)}% |`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
