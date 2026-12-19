import type {
  AiRunInput,
  Answer,
  CalibrationEvent,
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
import { isDemoMode } from "@/lib/config";
import { createMemoryRepo } from "./memory";
import { createSupabaseRepo } from "./supabase";

export interface ParakhRepo {
  readonly mode: "memory" | "supabase";

  // Exams & Questions
  listExams(ownerId?: string | null): Promise<ExamListItem[]>;
  getExam(examId: string): Promise<ExamWithQuestions | null>;
  createExam(input: ExamInput, ownerId?: string | null): Promise<ExamWithQuestions>;
  getQuestion(questionId: string): Promise<Question | null>;

  // Students
  listStudents(examId: string): Promise<Student[]>;
  getStudent(studentId: string): Promise<Student | null>;
  createStudent(input: StudentInput): Promise<Student>;
  updateStudentStatus(
    studentId: string,
    status: StudentStatus,
    error?: string | null,
    processedAt?: string | null,
  ): Promise<Student>;

  // Pages & Storage
  listPages(studentId: string): Promise<Page[]>;
  listSignedPages(studentId: string): Promise<SignedPage[]>;
  createSignedUploads(
    student: Student,
    pages: UploadSignRequest["pages"],
  ): Promise<UploadSignResponse>;
  downloadPageBytes(storagePath: string): Promise<{ bytes: Buffer; mimeType: string }>;

  // Answers
  listAnswersByExam(examId: string): Promise<Answer[]>;
  listAnswersByStudent(studentId: string): Promise<Answer[]>;
  getAnswer(answerId: string): Promise<Answer | null>;
  upsertAnswer(
    answer: Omit<Answer, "id"> & { id?: string },
  ): Promise<Answer>;
  updateAnswer(
    answerId: string,
    patch: Partial<Omit<Answer, "id" | "student_id" | "question_id">>,
  ): Promise<Answer>;

  // Reports
  getReport(studentId: string): Promise<StoredReport | null>;
  saveReport(studentId: string, content: Report, marksHash: string): Promise<StoredReport>;

  // Rubric Ripple Calibration USP
  listCalibrationEvents(examId: string): Promise<CalibrationEvent[]>;
  recordCalibrationEvent(input: {
    exam_id: string;
    question_id: string;
    question_number: number;
    rubric_id: string;
    rubric_text: string;
    source_answer_id: string | null;
    note: string;
    previous_awarded: number | null;
    new_awarded: number;
    affected_answer_ids: string[];
    created_by: string | null;
    created_by_name: string;
  }): Promise<CalibrationEvent>;

  // AI run logs
  logAiRun(run: AiRunInput): Promise<void>;
}

const globalForRepo = globalThis as unknown as {
  __parakhMemoryRepo?: ParakhRepo;
  __parakhSupabaseRepo?: ParakhRepo;
};

export function getRepo(): ParakhRepo {
  if (isDemoMode()) {
    if (!globalForRepo.__parakhMemoryRepo) {
      globalForRepo.__parakhMemoryRepo = createMemoryRepo();
    }
    return globalForRepo.__parakhMemoryRepo;
  }

  if (!globalForRepo.__parakhSupabaseRepo) {
    globalForRepo.__parakhSupabaseRepo = createSupabaseRepo();
  }
  return globalForRepo.__parakhSupabaseRepo;
}
