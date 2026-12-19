import { createClient, type SupabaseClient } from "@supabase/supabase-js";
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
  StoredFlag,
  StoredReport,
  Student,
  StudentInput,
  StudentStatus,
  UploadSignRequest,
  UploadSignResponse,
} from "@/lib/contracts";
import type { ParakhRepo } from "./index";

const SCANS_BUCKET = "scans";
const SIGNED_URL_TTL_SECONDS = 3600;

function getClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function mapAnswer(row: Record<string, unknown>): Answer {
  return {
    id: String(row.id),
    student_id: String(row.student_id),
    question_id: String(row.question_id),
    attempted: Boolean(row.attempted),
    transcript: typeof row.transcript === "string" ? row.transcript : "",
    legibility: row.legibility === null || row.legibility === undefined ? null : Number(row.legibility),
    page_refs: Array.isArray(row.page_refs) ? row.page_refs.map(Number) : [],
    transcript_edited: Boolean(row.transcript_edited),
    grade: (row.grade as Answer["grade"]) ?? null,
    confidence: row.confidence === null || row.confidence === undefined ? null : Number(row.confidence),
    marks_ai: row.marks_ai === null || row.marks_ai === undefined ? null : Number(row.marks_ai),
    marks_final: row.marks_final === null || row.marks_final === undefined ? null : Number(row.marks_final),
    overridden: Boolean(row.overridden),
    flags: Array.isArray(row.flags) ? (row.flags as StoredFlag[]) : [],
    review_status: row.review_status === "approved" ? "approved" : "pending",
    embedding: Array.isArray(row.embedding) ? row.embedding.map(Number) : null,
  };
}

function mapQuestion(row: Record<string, unknown>): Question {
  return {
    id: String(row.id),
    exam_id: String(row.exam_id),
    number: Number(row.number),
    prompt: String(row.prompt),
    topic: String(row.topic),
    max_marks: Number(row.max_marks),
    model_answer: String(row.model_answer),
    rubric: row.rubric as Question["rubric"],
  };
}

function mapStudent(row: Record<string, unknown>): Student {
  return {
    id: String(row.id),
    exam_id: String(row.exam_id),
    name: String(row.name),
    roll_no: String(row.roll_no),
    status: row.status as StudentStatus,
    error: typeof row.error === "string" ? row.error : null,
    processed_at: typeof row.processed_at === "string" ? row.processed_at : null,
  };
}

export function createSupabaseRepo(): ParakhRepo {
  const supabase = getClient();

  return {
    mode: "supabase",

    async listExams(ownerId?: string | null): Promise<ExamListItem[]> {
      let query = supabase
        .from("exams")
        .select("*")
        .order("created_at", { ascending: false });
      if (ownerId) {
        query = query.or(`owner_id.eq.${ownerId},owner_id.is.null`);
      }
      const { data: examsData, error } = await query;
      if (error) throw new Error(error.message);

      const items: ExamListItem[] = [];
      for (const raw of examsData ?? []) {
        const exam = raw as Exam;
        const [{ data: qs }, { data: sts }] = await Promise.all([
          supabase.from("questions").select("id, max_marks").eq("exam_id", exam.id),
          supabase.from("students").select("id").eq("exam_id", exam.id),
        ]);

        const studentIds = (sts ?? []).map((s) => String(s.id));
        let reviewed = 0;
        let totalAnswers = 0;
        let flagged = 0;

        if (studentIds.length > 0) {
          const { data: ans } = await supabase
            .from("answers")
            .select("review_status, flags")
            .in("student_id", studentIds);
          totalAnswers = ans?.length ?? 0;
          reviewed = (ans ?? []).filter((a) => a.review_status === "approved").length;
          flagged = (ans ?? []).filter(
            (a) => Array.isArray(a.flags) && a.flags.length > 0,
          ).length;
        }

        items.push({
          ...exam,
          question_count: qs?.length ?? 0,
          total_marks: (qs ?? []).reduce((s, q) => s + Number(q.max_marks), 0),
          student_count: studentIds.length,
          reviewed_count: reviewed,
          total_answers: totalAnswers,
          flagged_count: flagged,
        });
      }
      return items;
    },

    async getExam(examId: string): Promise<ExamWithQuestions | null> {
      const { data: exam, error } = await supabase
        .from("exams")
        .select("*")
        .eq("id", examId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!exam) return null;

      const { data: qs, error: qErr } = await supabase
        .from("questions")
        .select("*")
        .eq("exam_id", examId)
        .order("number", { ascending: true });
      if (qErr) throw new Error(qErr.message);

      return {
        ...(exam as Exam),
        questions: (qs ?? []).map((r) => mapQuestion(r as Record<string, unknown>)),
      };
    },

    async createExam(input: ExamInput, ownerId?: string | null): Promise<ExamWithQuestions> {
      const insertPayload: Record<string, unknown> = {
        title: input.title.trim(),
        subject: input.subject.trim(),
      };
      if (ownerId) insertPayload.owner_id = ownerId;

      const { data: exam, error } = await supabase
        .from("exams")
        .insert(insertPayload)
        .select("*")
        .single();
      if (error) throw new Error(error.message);

      const qRows = input.questions.map((q) => ({
        exam_id: exam.id,
        number: q.number,
        prompt: q.prompt.trim(),
        topic: q.topic.trim(),
        max_marks: q.max_marks,
        model_answer: q.model_answer.trim(),
        rubric: q.rubric,
      }));

      const { data: insertedQs, error: qErr } = await supabase
        .from("questions")
        .insert(qRows)
        .select("*")
        .order("number", { ascending: true });
      if (qErr) throw new Error(qErr.message);

      return {
        ...(exam as Exam),
        questions: (insertedQs ?? []).map((r) => mapQuestion(r as Record<string, unknown>)),
      };
    },

    async getQuestion(questionId: string): Promise<Question | null> {
      const { data, error } = await supabase
        .from("questions")
        .select("*")
        .eq("id", questionId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapQuestion(data as Record<string, unknown>) : null;
    },

    async listStudents(examId: string): Promise<Student[]> {
      const { data, error } = await supabase
        .from("students")
        .select("*")
        .eq("exam_id", examId)
        .order("roll_no", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => mapStudent(r as Record<string, unknown>));
    },

    async getStudent(studentId: string): Promise<Student | null> {
      const { data, error } = await supabase
        .from("students")
        .select("*")
        .eq("id", studentId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapStudent(data as Record<string, unknown>) : null;
    },

    async createStudent(input: StudentInput): Promise<Student> {
      const { data, error } = await supabase
        .from("students")
        .insert({
          exam_id: input.exam_id,
          name: input.name.trim(),
          roll_no: input.roll_no.trim(),
          status: "draft",
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return mapStudent(data as Record<string, unknown>);
    },

    async updateStudentStatus(
      studentId: string,
      status: StudentStatus,
      errorMessage: string | null = null,
      processedAt: string | null = null,
    ): Promise<Student> {
      const payload: Record<string, unknown> = { status, error: errorMessage };
      if (processedAt !== null) payload.processed_at = processedAt;

      const { data, error } = await supabase
        .from("students")
        .update(payload)
        .eq("id", studentId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return mapStudent(data as Record<string, unknown>);
    },

    async listPages(studentId: string): Promise<Page[]> {
      const { data, error } = await supabase
        .from("pages")
        .select("*")
        .eq("student_id", studentId)
        .order("page_no", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []) as Page[];
    },

    async listSignedPages(studentId: string): Promise<SignedPage[]> {
      const list = await this.listPages(studentId);
      if (list.length === 0) return [];
      const paths = list.map((p) => p.storage_path);
      const { data: signed, error } = await supabase.storage
        .from(SCANS_BUCKET)
        .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
      if (error) throw new Error(error.message);

      return list.map((p, idx) => ({
        ...p,
        url: signed?.[idx]?.signedUrl ?? "",
      }));
    },

    async createSignedUploads(
      student: Student,
      pageSpecs: UploadSignRequest["pages"],
    ): Promise<UploadSignResponse> {
      // Remove previous pages for this student before inserting new batch
      await supabase.from("pages").delete().eq("student_id", student.id);

      const rows = pageSpecs.map((spec) => ({
        student_id: student.id,
        page_no: spec.page_no,
        storage_path: `${student.exam_id}/${student.id}/${spec.page_no}.jpg`,
        width: spec.width,
        height: spec.height,
      }));

      const { data: inserted, error } = await supabase
        .from("pages")
        .insert(rows)
        .select("*");
      if (error) throw new Error(error.message);

      const uploads: UploadSignResponse["uploads"] = [];
      for (const row of inserted ?? []) {
        const page = row as Page;
        const { data: signed, error: signErr } = await supabase.storage
          .from(SCANS_BUCKET)
          .createSignedUploadUrl(page.storage_path, { upsert: true });
        if (signErr || !signed) {
          throw new Error(signErr?.message ?? "Could not create signed upload URL");
        }
        uploads.push({
          page_id: page.id,
          page_no: page.page_no,
          storage_path: page.storage_path,
          signed_url: signed.signedUrl,
          token: signed.token,
        });
      }

      await this.updateStudentStatus(student.id, "uploaded", null, null);
      return { uploads };
    },

    async downloadPageBytes(
      storagePath: string,
    ): Promise<{ bytes: Buffer; mimeType: string }> {
      const { data, error } = await supabase.storage
        .from(SCANS_BUCKET)
        .download(storagePath);
      if (error || !data) {
        throw new Error(error?.message ?? `Failed to download ${storagePath}`);
      }
      const arrBuf = await data.arrayBuffer();
      return {
        bytes: Buffer.from(arrBuf),
        mimeType: data.type || "image/jpeg",
      };
    },

    async listAnswersByExam(examId: string): Promise<Answer[]> {
      const students = await this.listStudents(examId);
      const ids = students.map((s) => s.id);
      if (ids.length === 0) return [];

      const { data, error } = await supabase
        .from("answers")
        .select("*")
        .in("student_id", ids);
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => mapAnswer(r as Record<string, unknown>));
    },

    async listAnswersByStudent(studentId: string): Promise<Answer[]> {
      const { data, error } = await supabase
        .from("answers")
        .select("*")
        .eq("student_id", studentId);
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => mapAnswer(r as Record<string, unknown>));
    },

    async getAnswer(answerId: string): Promise<Answer | null> {
      const { data, error } = await supabase
        .from("answers")
        .select("*")
        .eq("id", answerId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapAnswer(data as Record<string, unknown>) : null;
    },

    async upsertAnswer(input: Omit<Answer, "id"> & { id?: string }): Promise<Answer> {
      const { id, ...rest } = input;
      const payload = id ? { id, ...rest } : rest;
      const { data, error } = await supabase
        .from("answers")
        .upsert(payload, { onConflict: "student_id,question_id" })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return mapAnswer(data as Record<string, unknown>);
    },

    async updateAnswer(
      answerId: string,
      patch: Partial<Omit<Answer, "id" | "student_id" | "question_id">>,
    ): Promise<Answer> {
      const { data, error } = await supabase
        .from("answers")
        .update(patch)
        .eq("id", answerId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return mapAnswer(data as Record<string, unknown>);
    },

    async getReport(studentId: string): Promise<StoredReport | null> {
      const { data, error } = await supabase
        .from("reports")
        .select("*")
        .eq("student_id", studentId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return data as StoredReport;
    },

    async saveReport(
      studentId: string,
      content: Report,
      marksHash: string,
    ): Promise<StoredReport> {
      const payload = {
        student_id: studentId,
        content,
        marks_hash: marksHash,
        generated_at: new Date().toISOString(),
      };
      const { data, error } = await supabase
        .from("reports")
        .upsert(payload, { onConflict: "student_id" })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return data as StoredReport;
    },

    async listCalibrationEvents(examId: string): Promise<CalibrationEvent[]> {
      const { data, error } = await supabase
        .from("calibration_events")
        .select("*")
        .eq("exam_id", examId)
        .order("created_at", { ascending: false });
      if (error) {
        // Gracefully return empty if migration 0002 hasn't been applied yet
        console.error("Could not load calibration_events:", error.message);
        return [];
      }

      const { data: qs } = await supabase
        .from("questions")
        .select("id, number, rubric")
        .eq("exam_id", examId);

      const qMap = new Map<string, { number: number; rubric: Question["rubric"] }>();
      for (const q of qs ?? []) {
        qMap.set(String(q.id), {
          number: Number(q.number),
          rubric: q.rubric as Question["rubric"],
        });
      }

      return (data ?? []).map((row) => {
        const q = qMap.get(String(row.question_id));
        const rText =
          q?.rubric.find((r) => r.id === String(row.rubric_id))?.text ??
          String(row.rubric_id);
        return {
          id: String(row.id),
          exam_id: String(row.exam_id),
          question_id: String(row.question_id),
          question_number: q?.number ?? 1,
          rubric_id: String(row.rubric_id),
          rubric_text: rText,
          source_answer_id: row.source_answer_id ? String(row.source_answer_id) : null,
          note: String(row.note ?? ""),
          previous_awarded:
            row.previous_awarded === null || row.previous_awarded === undefined
              ? null
              : Number(row.previous_awarded),
          new_awarded: Number(row.new_awarded),
          affected_count: Number(row.affected_count ?? 0),
          created_by_name: String(row.created_by_name ?? "Faculty"),
          created_at: String(row.created_at),
        };
      });
    },

    async recordCalibrationEvent(input): Promise<CalibrationEvent> {
      const { data, error } = await supabase
        .from("calibration_events")
        .insert({
          exam_id: input.exam_id,
          question_id: input.question_id,
          rubric_id: input.rubric_id,
          source_answer_id: input.source_answer_id,
          note: input.note,
          previous_awarded: input.previous_awarded,
          new_awarded: input.new_awarded,
          affected_answer_ids: input.affected_answer_ids,
          affected_count: input.affected_answer_ids.length,
          created_by: input.created_by,
          created_by_name: input.created_by_name,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);

      return {
        id: String(data.id),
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
        created_at: String(data.created_at),
      };
    },

    async logAiRun(run: AiRunInput): Promise<void> {
      const { error } = await supabase.from("ai_runs").insert(run);
      if (error) {
        // Logging failures must not crash the grading pipeline
        console.error("Failed to log ai_run:", error.message);
      }
    },
  };
}
