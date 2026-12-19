import pLimit from "p-limit";
import { config } from "@/lib/config";
import type { Answer, Student } from "@/lib/contracts";
import { computeFlags } from "@/lib/logic/flags";
import { computeMarksFromGrade } from "@/lib/logic/marks";
import { wordCount } from "@/lib/logic/similarity";
import { getRepo } from "@/lib/repo";
import { embedTranscripts } from "./embed";
import { gradeAnswerText } from "./grade";
import { transcribeStudentSheets } from "./transcribe";

/**
 * Runs the idempotent two-pass student evaluation pipeline (PRD §6.2):
 *   transcribing → pass 1 (vision) → upsert answers
 *   grading      → pass 2 (text, concurrency 3) → marks + flags
 *                → embed transcripts >= 25 words (batch)
 *   ready        (or failed only if pass 1 fails after retries)
 */
export async function processStudentPipeline(
  studentId: string,
  options: { force?: boolean } = {},
): Promise<Student> {
  const repo = getRepo();
  const student = await repo.getStudent(studentId);
  if (!student) throw new Error(`Student not found: ${studentId}`);

  const exam = await repo.getExam(student.exam_id);
  if (!exam) throw new Error(`Exam not found: ${student.exam_id}`);

  const pages = await repo.listPages(studentId);
  if (pages.length === 0) {
    throw new Error("No scanned pages uploaded for this student yet.");
  }

  if (repo.mode === "memory" && !config.gemini.apiKey) {
    // Offline DEMO_MODE simulation: keep seeded data intact and mark student ready
    if (student.status === "ready" && !options.force) return student;
    return repo.updateStudentStatus(
      studentId,
      "ready",
      null,
      new Date().toISOString(),
    );
  }

  const existingAnswers = await repo.listAnswersByStudent(studentId);
  const existingByQ = new Map(existingAnswers.map((a) => [a.question_id, a]));

  // Stage 1: Transcribing
  await repo.updateStudentStatus(studentId, "transcribing", null, null);
  let upsertedAnswers: Answer[] = [];

  try {
    const needTranscription =
      options.force || existingAnswers.length < exam.questions.length;

    if (needTranscription) {
      const images = await Promise.all(
        pages.map(async (p) => {
          const { bytes, mimeType } = await repo.downloadPageBytes(p.storage_path);
          return {
            mimeType,
            dataBase64: bytes.toString("base64"),
          };
        }),
      );

      const transcription = await transcribeStudentSheets({
        studentId,
        questions: exam.questions,
        images,
      });

      const byNum = new Map(transcription.answers.map((a) => [a.question_number, a]));

      for (const q of exam.questions) {
        const t = byNum.get(q.number);
        const existing = existingByQ.get(q.id);

        if (existing && !options.force) {
          upsertedAnswers.push(existing);
          continue;
        }

        const attempted = t?.attempted ?? false;
        const transcript = attempted ? (t?.transcript ?? "").trim() : "";
        const legibility = t?.legibility ?? (attempted ? 0.5 : 1);
        const pageRefs = t?.page_refs?.length ? t.page_refs : [1];

        const initialFlags = computeFlags(
          {
            attempted,
            transcript,
            legibility,
            confidence: null,
            gradingFailed: false,
            maxMarks: q.max_marks,
          },
          config.thresholds,
        );

        const saved = await repo.upsertAnswer({
          student_id: studentId,
          question_id: q.id,
          attempted,
          transcript,
          legibility,
          page_refs: pageRefs,
          transcript_edited: false,
          grade: null,
          confidence: attempted ? null : 1,
          marks_ai: attempted ? null : 0,
          marks_final: null,
          overridden: false,
          flags: initialFlags,
          review_status: "pending",
          embedding: null,
        });
        upsertedAnswers.push(saved);
      }
    } else {
      upsertedAnswers = existingAnswers;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Transcription failed";
    return repo.updateStudentStatus(studentId, "failed", message, null);
  }

  // Stage 2: Grading (concurrency 3, granular failures)
  await repo.updateStudentStatus(studentId, "grading", null, null);
  const questionById = new Map(exam.questions.map((q) => [q.id, q]));
  const gradeLimit = pLimit(3);

  const gradedAnswers = await Promise.all(
    upsertedAnswers.map((ans) =>
      gradeLimit(async () => {
        const q = questionById.get(ans.question_id);
        if (!q) return ans;
        if (!ans.attempted) return ans;
        if (ans.grade && !options.force) return ans;

        try {
          const grade = await gradeAnswerText({
            studentId,
            answerId: ans.id,
            question: q,
            transcript: ans.transcript,
          });
          const marksAi = computeMarksFromGrade(grade, q.rubric, q.max_marks);
          const flags = computeFlags(
            {
              attempted: true,
              transcript: ans.transcript,
              legibility: ans.legibility,
              confidence: grade.confidence,
              gradingFailed: false,
              maxMarks: q.max_marks,
            },
            config.thresholds,
          );

          return repo.updateAnswer(ans.id, {
            grade,
            confidence: grade.confidence,
            marks_ai: marksAi,
            flags,
          });
        } catch {
          // Granular failure: flag grading_failed without failing the whole student (PRD §6.2)
          const flags = computeFlags(
            {
              attempted: true,
              transcript: ans.transcript,
              legibility: ans.legibility,
              confidence: null,
              gradingFailed: true,
              maxMarks: q.max_marks,
            },
            config.thresholds,
          );
          return repo.updateAnswer(ans.id, {
            grade: null,
            confidence: null,
            marks_ai: null,
            flags,
          });
        }
      }),
    ),
  );

  // Stage 3: Batch embeddings for transcripts >= SIMILARITY_MIN_WORDS
  const toEmbed = gradedAnswers.filter(
    (a) =>
      a.attempted &&
      wordCount(a.transcript) >= config.thresholds.similarityMinWords &&
      (options.force || !a.embedding),
  );

  if (toEmbed.length > 0) {
    try {
      const vectors = await embedTranscripts({
        texts: toEmbed.map((a) => a.transcript),
        studentId,
      });
      await Promise.all(
        toEmbed.map((a, idx) => {
          const vec = vectors[idx];
          if (!vec || vec.length === 0) return Promise.resolve(a);
          return repo.updateAnswer(a.id, { embedding: vec });
        }),
      );
    } catch (err) {
      // Embeddings are non-fatal; similarity route can recompute missing vectors on demand
      console.error("Embedding batch failed:", err);
    }
  }

  return repo.updateStudentStatus(
    studentId,
    "ready",
    null,
    new Date().toISOString(),
  );
}
