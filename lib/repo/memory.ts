import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import seedData from "@/fixtures/demo-seed.json";
import type {
  AiRunInput,
  Answer,
  CalibrationEvent,
  Exam,
  ExamInput,
  ExamListItem,
  ExamWithQuestions,
  Page,
  Question,
  Report,
  SignedPage,
  StoredReport,
  Student,
  StudentInput,
  StudentStatus,
  UploadSignRequest,
  UploadSignResponse,
} from "@/lib/contracts";
import { buildLocalEmbedding } from "@/lib/logic/similarity";
import { computeMarksHash } from "@/lib/logic/marks";
import type { ParakhRepo } from "./index";

interface SeedShape {
  exams: Exam[];
  questions: Question[];
  students: Student[];
  pages: Page[];
  answers: Answer[];
  reports: StoredReport[];
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function createMemoryRepo(): ParakhRepo {
  const seed = structuredClone(seedData) as SeedShape;

  const exams = new Map<string, Exam>(seed.exams.map((e) => [e.id, e]));
  const questions = new Map<string, Question>(seed.questions.map((q) => [q.id, q]));
  const students = new Map<string, Student>(seed.students.map((s) => [s.id, s]));
  const pages = new Map<string, Page>(seed.pages.map((p) => [p.id, p]));
  const reports = new Map<string, StoredReport>(
    seed.reports.map((r) => [r.student_id, r]),
  );
  const calibrationEvents: CalibrationEvent[] = [
    {
      id: "cal-seed-1",
      exam_id: "exam-bio-101",
      question_id: "q-4",
      question_number: 4,
      rubric_id: "r-4b",
      rubric_text: "Specifies passive movement down the water potential gradient",
      source_answer_id: "ans-rohan-4",
      note: "Accepted 'dilute to concentrated without ATP' as equivalent to water potential gradient.",
      previous_awarded: 0.5,
      new_awarded: 1,
      affected_count: 2,
      created_by_name: "Dr. Meera Nair",
      created_at: "2026-12-19T12:15:00.000Z",
    },
  ];
  const aiRuns: AiRunInput[] = [];

  const answers = new Map<string, Answer>();
  for (const a of seed.answers) {
    answers.set(a.id, {
      ...a,
      embedding:
        a.embedding ?? (a.attempted && a.transcript ? buildLocalEmbedding(a.transcript) : null),
    });
  }

  // Keep seeded report hashes aligned with computed marks hashes
  for (const r of seed.reports) {
    const sAns = Array.from(answers.values()).filter((a) => a.student_id === r.student_id);
    reports.set(r.student_id, {
      ...r,
      marks_hash: computeMarksHash(sAns),
    });
  }

  function examQuestions(examId: string): Question[] {
    return Array.from(questions.values())
      .filter((q) => q.exam_id === examId)
      .sort((a, b) => a.number - b.number);
  }

  function examStudents(examId: string): Student[] {
    return Array.from(students.values())
      .filter((s) => s.exam_id === examId)
      .sort((a, b) => a.roll_no.localeCompare(b.roll_no));
  }

  function examAnswers(examId: string): Answer[] {
    const sIds = new Set(examStudents(examId).map((s) => s.id));
    return Array.from(answers.values()).filter((a) => sIds.has(a.student_id));
  }

  return {
    mode: "memory",

    async listExams(_ownerId?: string | null): Promise<ExamListItem[]> {
      void _ownerId;
      return Array.from(exams.values())
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((exam) => {
          const qs = examQuestions(exam.id);
          const sts = examStudents(exam.id);
          const ans = examAnswers(exam.id);
          const reviewed = ans.filter((a) => a.review_status === "approved").length;
          const flagged = ans.filter((a) => a.flags.length > 0).length;
          return {
            ...exam,
            question_count: qs.length,
            total_marks: qs.reduce((sum, q) => sum + q.max_marks, 0),
            student_count: sts.length,
            reviewed_count: reviewed,
            total_answers: ans.length,
            flagged_count: flagged,
          };
        });
    },

    async getExam(examId: string): Promise<ExamWithQuestions | null> {
      const exam = exams.get(examId);
      if (!exam) return null;
      return {
        ...exam,
        questions: examQuestions(examId),
      };
    },

    async createExam(input: ExamInput, _ownerId?: string | null): Promise<ExamWithQuestions> {
      void _ownerId;
      const id = makeId("exam");
      const exam: Exam = {
        id,
        title: input.title.trim(),
        subject: input.subject.trim(),
        created_at: new Date().toISOString(),
      };
      exams.set(id, exam);

      const createdQuestions: Question[] = input.questions.map((q) => {
        const qId = makeId("q");
        const row: Question = {
          id: qId,
          exam_id: id,
          number: q.number,
          prompt: q.prompt.trim(),
          topic: q.topic.trim(),
          max_marks: q.max_marks,
          model_answer: q.model_answer.trim(),
          rubric: q.rubric.map((r) => ({
            id: r.id || makeId("r"),
            text: r.text.trim(),
            marks: r.marks,
          })),
        };
        questions.set(qId, row);
        return row;
      });

      return { ...exam, questions: createdQuestions };
    },

    async getQuestion(questionId: string): Promise<Question | null> {
      return questions.get(questionId) ?? null;
    },

    async listStudents(examId: string): Promise<Student[]> {
      return examStudents(examId);
    },

    async getStudent(studentId: string): Promise<Student | null> {
      return students.get(studentId) ?? null;
    },

    async createStudent(input: StudentInput): Promise<Student> {
      const id = makeId("stu");
      const student: Student = {
        id,
        exam_id: input.exam_id,
        name: input.name.trim(),
        roll_no: input.roll_no.trim(),
        status: "draft",
        error: null,
        processed_at: null,
      };
      students.set(id, student);
      return student;
    },

    async updateStudentStatus(
      studentId: string,
      status: StudentStatus,
      error: string | null = null,
      processedAt: string | null = null,
    ): Promise<Student> {
      const existing = students.get(studentId);
      if (!existing) throw new Error(`Student not found: ${studentId}`);
      const updated: Student = {
        ...existing,
        status,
        error,
        processed_at: processedAt ?? existing.processed_at,
      };
      students.set(studentId, updated);
      return updated;
    },

    async listPages(studentId: string): Promise<Page[]> {
      return Array.from(pages.values())
        .filter((p) => p.student_id === studentId)
        .sort((a, b) => a.page_no - b.page_no);
    },

    async listSignedPages(studentId: string): Promise<SignedPage[]> {
      const list = await this.listPages(studentId);
      return list.map((p) => ({
        ...p,
        url: p.storage_path.startsWith("/") ? p.storage_path : "/demo/generic-p1.svg",
      }));
    },

    async createSignedUploads(
      student: Student,
      pageSpecs: UploadSignRequest["pages"],
    ): Promise<UploadSignResponse> {
      // Remove existing pages for this student and replace with new page specs
      for (const [id, p] of pages.entries()) {
        if (p.student_id === student.id) pages.delete(id);
      }

      const uploads = pageSpecs.map((spec) => {
        const pageId = makeId("p");
        const storagePath = `${student.exam_id}/${student.id}/${spec.page_no}.jpg`;
        pages.set(pageId, {
          id: pageId,
          student_id: student.id,
          page_no: spec.page_no,
          storage_path: "/demo/generic-p1.svg",
          width: spec.width,
          height: spec.height,
        });
        return {
          page_id: pageId,
          page_no: spec.page_no,
          storage_path: storagePath,
          signed_url: `/api/demo/upload-noop`,
        };
      });

      const current = students.get(student.id);
      if (current) {
        students.set(student.id, { ...current, status: "uploaded", error: null });
      }

      return { uploads };
    },

    async downloadPageBytes(
      storagePath: string,
    ): Promise<{ bytes: Buffer; mimeType: string }> {
      const rel = storagePath.replace(/^\/+/, "");
      const fullPath = path.join(process.cwd(), "public", rel);
      const bytes = await fs.readFile(fullPath);
      const mimeType = storagePath.endsWith(".svg")
        ? "image/svg+xml"
        : storagePath.endsWith(".png")
          ? "image/png"
          : "image/jpeg";
      return { bytes, mimeType };
    },

    async listAnswersByExam(examId: string): Promise<Answer[]> {
      return examAnswers(examId);
    },

    async listAnswersByStudent(studentId: string): Promise<Answer[]> {
      return Array.from(answers.values()).filter((a) => a.student_id === studentId);
    },

    async getAnswer(answerId: string): Promise<Answer | null> {
      return answers.get(answerId) ?? null;
    },

    async upsertAnswer(input: Omit<Answer, "id"> & { id?: string }): Promise<Answer> {
      const existing = Array.from(answers.values()).find(
        (a) =>
          (input.id && a.id === input.id) ||
          (a.student_id === input.student_id && a.question_id === input.question_id),
      );
      const id = existing?.id ?? input.id ?? makeId("ans");
      const saved: Answer = { ...input, id };
      answers.set(id, saved);
      return saved;
    },

    async updateAnswer(
      answerId: string,
      patch: Partial<Omit<Answer, "id" | "student_id" | "question_id">>,
    ): Promise<Answer> {
      const existing = answers.get(answerId);
      if (!existing) throw new Error(`Answer not found: ${answerId}`);
      const updated: Answer = { ...existing, ...patch };
      answers.set(answerId, updated);
      return updated;
    },

    async getReport(studentId: string): Promise<StoredReport | null> {
      return reports.get(studentId) ?? null;
    },

    async saveReport(
      studentId: string,
      content: Report,
      marksHash: string,
    ): Promise<StoredReport> {
      const row: StoredReport = {
        student_id: studentId,
        content,
        marks_hash: marksHash,
        generated_at: new Date().toISOString(),
      };
      reports.set(studentId, row);
      return row;
    },

    async listCalibrationEvents(examId: string): Promise<CalibrationEvent[]> {
      return calibrationEvents
        .filter((e) => e.exam_id === examId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async recordCalibrationEvent(input): Promise<CalibrationEvent> {
      const event: CalibrationEvent = {
        id: makeId("cal"),
        exam_id: input.exam_id,
        question_id: input.question_id,
        question_number: input.question_number,
        rubric_id: input.rubric_id,
        rubric_text: input.rubric_text,
        source_answer_id: input.source_answer_id,
        note: input.note,
        previous_awarded: input.previous_awarded,
        new_awarded: input.new_awarded,
        affected_count: input.affected_answer_ids.length,
        created_by_name: input.created_by_name,
        created_at: new Date().toISOString(),
      };
      calibrationEvents.unshift(event);
      return event;
    },

    async logAiRun(run: AiRunInput): Promise<void> {
      aiRuns.push(run);
    },
  };
}
