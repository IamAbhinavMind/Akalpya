import { z } from "zod";

// ---------------------------------------------------------------------------
// Core Exam & Rubric Contracts (PRD §6.4)
// ---------------------------------------------------------------------------

export const RubricPointSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1, "Rubric point text is required").max(300),
  marks: z
    .number()
    .finite()
    .positive("Marks must be greater than 0")
    .multipleOf(0.5, "Marks must be in steps of 0.5"),
});
export type RubricPoint = z.infer<typeof RubricPointSchema>;

export const QuestionInputSchema = z
  .object({
    number: z.number().int().positive(),
    prompt: z.string().min(3, "Question prompt is required"),
    topic: z.string().min(1, "Topic is required"),
    max_marks: z
      .number()
      .finite()
      .positive("Max marks must be greater than 0")
      .multipleOf(0.5, "Max marks must be in steps of 0.5"),
    model_answer: z.string().min(5, "Model answer is required"),
    rubric: z.array(RubricPointSchema).min(1, "Add at least one rubric point"),
  })
  .superRefine((q, ctx) => {
    const sum = Math.round(q.rubric.reduce((acc, r) => acc + r.marks, 0) * 100) / 100;
    const target = Math.round(q.max_marks * 100) / 100;
    if (sum !== target) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Rubric marks sum to ${sum}, expected ${target}`,
        path: ["rubric"],
      });
    }
  });
export type QuestionInput = z.infer<typeof QuestionInputSchema>;

export const QuestionSchema = z.object({
  id: z.string().min(1),
  exam_id: z.string().min(1),
  number: z.number().int().positive(),
  prompt: z.string().min(1),
  topic: z.string().min(1),
  max_marks: z.number().finite().positive(),
  model_answer: z.string().min(1),
  rubric: z.array(RubricPointSchema).min(1),
});
export type Question = z.infer<typeof QuestionSchema>;

export const ExamInputSchema = z.object({
  title: z.string().min(2, "Exam title is required").max(160),
  subject: z.string().min(2, "Subject is required").max(120),
  questions: z.array(QuestionInputSchema).min(1, "Add at least one question"),
});
export type ExamInput = z.infer<typeof ExamInputSchema>;

export const ExamSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  subject: z.string().min(1),
  created_at: z.string(),
});
export type Exam = z.infer<typeof ExamSchema>;

export const ExamWithQuestionsSchema = ExamSchema.extend({
  questions: z.array(QuestionSchema),
});
export type ExamWithQuestions = z.infer<typeof ExamWithQuestionsSchema>;

export const ExamListItemSchema = ExamSchema.extend({
  question_count: z.number().int().nonnegative(),
  total_marks: z.number().nonnegative(),
  student_count: z.number().int().nonnegative(),
  reviewed_count: z.number().int().nonnegative(),
  total_answers: z.number().int().nonnegative(),
  flagged_count: z.number().int().nonnegative(),
});
export type ExamListItem = z.infer<typeof ExamListItemSchema>;

// ---------------------------------------------------------------------------
// Student & Page Contracts (PRD §5.1)
// ---------------------------------------------------------------------------

export const StudentStatusSchema = z.enum([
  "draft",
  "uploaded",
  "queued",
  "transcribing",
  "grading",
  "ready",
  "failed",
]);
export type StudentStatus = z.infer<typeof StudentStatusSchema>;

export const StudentSchema = z.object({
  id: z.string().min(1),
  exam_id: z.string().min(1),
  name: z.string().min(1),
  roll_no: z.string().min(1),
  status: StudentStatusSchema,
  error: z.string().nullable(),
  processed_at: z.string().nullable(),
});
export type Student = z.infer<typeof StudentSchema>;

export const StudentInputSchema = z.object({
  exam_id: z.string().min(1),
  name: z.string().min(1, "Student name is required").max(120),
  roll_no: z.string().min(1, "Roll number is required").max(40),
});
export type StudentInput = z.infer<typeof StudentInputSchema>;

export const PageSchema = z.object({
  id: z.string().min(1),
  student_id: z.string().min(1),
  page_no: z.number().int().positive(),
  storage_path: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type Page = z.infer<typeof PageSchema>;

export const SignedPageSchema = PageSchema.extend({
  url: z.string().min(1),
});
export type SignedPage = z.infer<typeof SignedPageSchema>;

export const UploadSignRequestSchema = z.object({
  student_id: z.string().min(1),
  pages: z
    .array(
      z.object({
        page_no: z.number().int().positive(),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(1000),
});
export type UploadSignRequest = z.infer<typeof UploadSignRequestSchema>;

export const UploadSignResponseSchema = z.object({
  uploads: z.array(
    z.object({
      page_id: z.string(),
      page_no: z.number().int().positive(),
      storage_path: z.string(),
      signed_url: z.string(),
      token: z.string().optional(),
    }),
  ),
});
export type UploadSignResponse = z.infer<typeof UploadSignResponseSchema>;

// ---------------------------------------------------------------------------
// AI Pass Output Contracts (PRD §6.4)
// ---------------------------------------------------------------------------

export const TranscriptionItemSchema = z.object({
  question_number: z.number().int().positive(),
  attempted: z.boolean(),
  transcript: z.string(),
  legibility: z.number().finite().min(0).max(1),
  page_refs: z.array(z.number().int().positive()),
});

export const TranscriptionSchema = z.object({
  answers: z.array(TranscriptionItemSchema),
});
export type Transcription = z.infer<typeof TranscriptionSchema>;

export const RubricScoreSchema = z.object({
  rubric_id: z.string().min(1),
  awarded: z.number().finite().min(0),
  evidence: z.string(),
});
export type RubricScore = z.infer<typeof RubricScoreSchema>;

export const GradeSchema = z.object({
  rubric_scores: z.array(RubricScoreSchema),
  reasoning: z.string().min(1).max(600),
  confidence: z.number().finite().min(0).max(1),
});
export type Grade = z.infer<typeof GradeSchema>;

export const RubricDraftSchema = z.object({
  points: z
    .array(
      z.object({
        text: z.string().min(1).max(200),
        marks: z.number().finite().positive().multipleOf(0.5),
      }),
    )
    .min(2)
    .max(5),
});
export type RubricDraft = z.infer<typeof RubricDraftSchema>;

export const RubricDraftRequestSchema = z.object({
  prompt: z.string().min(3),
  model_answer: z.string().min(5),
  max_marks: z.number().finite().positive().multipleOf(0.5),
});
export type RubricDraftRequest = z.infer<typeof RubricDraftRequestSchema>;

// ---------------------------------------------------------------------------
// Answer, Flag & Review Contracts (PRD §5.1, §6.5)
// ---------------------------------------------------------------------------

export const FlagSchema = z.enum([
  "low_confidence",
  "hard_to_read",
  "not_found",
  "grading_failed",
  "similar",
]);
export type Flag = z.infer<typeof FlagSchema>;

export const StoredFlagSchema = z.enum([
  "low_confidence",
  "hard_to_read",
  "not_found",
  "grading_failed",
]);
export type StoredFlag = z.infer<typeof StoredFlagSchema>;

export const ReviewStatusSchema = z.enum(["pending", "approved"]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const AnswerSchema = z.object({
  id: z.string().min(1),
  student_id: z.string().min(1),
  question_id: z.string().min(1),
  attempted: z.boolean(),
  transcript: z.string(),
  legibility: z.number().finite().min(0).max(1).nullable(),
  page_refs: z.array(z.number().int().positive()),
  transcript_edited: z.boolean(),
  grade: GradeSchema.nullable(),
  confidence: z.number().finite().min(0).max(1).nullable(),
  marks_ai: z.number().finite().nullable(),
  marks_final: z.number().finite().nullable(),
  overridden: z.boolean(),
  flags: z.array(StoredFlagSchema),
  review_status: ReviewStatusSchema,
  embedding: z.array(z.number().finite()).nullable(),
});
export type Answer = z.infer<typeof AnswerSchema>;

export const AnswerPatchSchema = z.object({
  transcript: z.string().optional(),
  marks_final: z.number().finite().min(0).nullable().optional(),
  review_status: ReviewStatusSchema.optional(),
});
export type AnswerPatch = z.infer<typeof AnswerPatchSchema>;

export const SimilarPeerSchema = z.object({
  student_id: z.string(),
  student_name: z.string(),
  roll_no: z.string(),
  answer_id: z.string(),
  transcript: z.string(),
  similarity: z.number().min(0).max(1),
  peer_model_similarity: z.number().min(0).max(1),
  self_model_similarity: z.number().min(0).max(1),
});
export type SimilarPeer = z.infer<typeof SimilarPeerSchema>;

export const ReviewAnswerItemSchema = AnswerSchema.omit({ embedding: true }).extend({
  flags: z.array(FlagSchema),
  question_number: z.number().int().positive(),
  student_name: z.string(),
  student_roll_no: z.string(),
  similar_peers: z.array(SimilarPeerSchema),
});
export type ReviewAnswerItem = z.infer<typeof ReviewAnswerItemSchema>;

export const StudentWithPagesSchema = StudentSchema.extend({
  pages: z.array(SignedPageSchema),
  answer_count: z.number().int().nonnegative(),
  reviewed_count: z.number().int().nonnegative(),
  flagged_count: z.number().int().nonnegative(),
  total_marks: z.number().nonnegative(),
  max_possible_marks: z.number().nonnegative(),
});
export type StudentWithPages = z.infer<typeof StudentWithPagesSchema>;

export const ReviewPayloadSchema = z.object({
  exam: ExamWithQuestionsSchema,
  students: z.array(StudentWithPagesSchema),
  items: z.array(ReviewAnswerItemSchema),
  summary: z.object({
    total_answers: z.number().int().nonnegative(),
    reviewed_answers: z.number().int().nonnegative(),
    flagged_answers: z.number().int().nonnegative(),
  }),
});
export type ReviewPayload = z.infer<typeof ReviewPayloadSchema>;

// ---------------------------------------------------------------------------
// Similarity Contracts (PRD §6.6)
// ---------------------------------------------------------------------------

export const SimilarityPairSchema = z.object({
  question_id: z.string(),
  question_number: z.number().int().positive(),
  question_topic: z.string(),
  student_a: z.object({
    id: z.string(),
    name: z.string(),
    roll_no: z.string(),
    answer_id: z.string(),
    transcript: z.string(),
    model_similarity: z.number().min(0).max(1),
  }),
  student_b: z.object({
    id: z.string(),
    name: z.string(),
    roll_no: z.string(),
    answer_id: z.string(),
    transcript: z.string(),
    model_similarity: z.number().min(0).max(1),
  }),
  similarity: z.number().min(0).max(1),
});
export type SimilarityPair = z.infer<typeof SimilarityPairSchema>;

// ---------------------------------------------------------------------------
// Insights / Analytics Contracts (PRD §6.7)
// ---------------------------------------------------------------------------

export const InsightsSchema = z.object({
  summary: z.object({
    students: z.number().int().nonnegative(),
    mean: z.number(),
    median: z.number(),
    max: z.number(),
    min: z.number(),
    max_possible: z.number(),
    reviewed: z.number().int().nonnegative(),
    total_answers: z.number().int().nonnegative(),
  }),
  distribution: z.array(
    z.object({
      label: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
  per_question: z.array(
    z.object({
      number: z.number().int().positive(),
      topic: z.string(),
      avg_pct: z.number(),
      avg_marks: z.number(),
      max_marks: z.number(),
    }),
  ),
  topics: z.array(
    z.object({
      topic: z.string(),
      avg_pct: z.number(),
      weak: z.boolean(),
      most_missed: z.array(
        z.object({
          text: z.string(),
          missed: z.number().int().nonnegative(),
          of: z.number().int().nonnegative(),
        }),
      ),
    }),
  ),
  similar_pairs: z.array(SimilarityPairSchema),
});
export type Insights = z.infer<typeof InsightsSchema>;

// ---------------------------------------------------------------------------
// Report Contracts (PRD §6.4, §6.8)
// ---------------------------------------------------------------------------

export const ReportSchema = z.object({
  strengths: z.array(z.string().min(1)).min(1).max(2),
  gaps: z
    .array(
      z.object({
        topic: z.string().min(1),
        issue: z.string().min(1),
        next_step: z.string().min(1),
      }),
    )
    .max(3),
  per_question: z.array(
    z.object({
      number: z.number().int().positive(),
      feedback: z.string().min(1),
    }),
  ),
});
export type Report = z.infer<typeof ReportSchema>;

export const StoredReportSchema = z.object({
  student_id: z.string(),
  content: ReportSchema,
  marks_hash: z.string(),
  generated_at: z.string(),
});
export type StoredReport = z.infer<typeof StoredReportSchema>;

export const StudentReportPayloadSchema = z.object({
  exam: ExamSchema,
  student: StudentSchema,
  questions: z.array(
    z.object({
      number: z.number().int().positive(),
      topic: z.string(),
      prompt: z.string(),
      max_marks: z.number(),
      effective_marks: z.number(),
      feedback: z.string(),
    }),
  ),
  total_marks: z.number(),
  max_possible_marks: z.number(),
  percentage: z.number(),
  report: ReportSchema,
  generated_at: z.string(),
  unapproved_count: z.number().int().nonnegative(),
});
export type StudentReportPayload = z.infer<typeof StudentReportPayloadSchema>;

// ---------------------------------------------------------------------------
// AI Runs & API Error Envelope (PRD §5.1, §6.1)
// ---------------------------------------------------------------------------

export const AiPassSchema = z.enum(["transcribe", "grade", "embed", "report", "rubric"]);
export type AiPass = z.infer<typeof AiPassSchema>;

export const AiRunInputSchema = z.object({
  student_id: z.string().nullable(),
  answer_id: z.string().nullable(),
  pass: AiPassSchema,
  model: z.string(),
  prompt_version: z.string(),
  latency_ms: z.number().int().nonnegative(),
  input_tokens: z.number().int().nonnegative().nullable(),
  output_tokens: z.number().int().nonnegative().nullable(),
  ok: z.boolean(),
  error: z.string().nullable(),
  raw: z.unknown().nullable(),
});
export type AiRunInput = z.infer<typeof AiRunInputSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    hint: z.string(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const StudentStatusPayloadSchema = z.object({
  id: z.string(),
  status: StudentStatusSchema,
  error: z.string().nullable(),
  processed_at: z.string().nullable(),
  progress: z.object({
    pages_uploaded: z.number().int().nonnegative(),
    answers_transcribed: z.number().int().nonnegative(),
    answers_graded: z.number().int().nonnegative(),
    total_questions: z.number().int().nonnegative(),
    flagged_count: z.number().int().nonnegative(),
  }),
});
export type StudentStatusPayload = z.infer<typeof StudentStatusPayloadSchema>;

// ---------------------------------------------------------------------------
// University Faculty Auth Contracts (Supabase Auth)
// ---------------------------------------------------------------------------

export const FacultyRoleSchema = z.enum([
  "professor",
  "assistant_professor",
  "lecturer",
  "teaching_assistant",
  "hod",
]);
export type FacultyRole = z.infer<typeof FacultyRoleSchema>;

export const FACULTY_ROLE_LABELS: Record<FacultyRole, string> = {
  hod: "Head of Department",
  professor: "Professor",
  assistant_professor: "Assistant Professor",
  lecturer: "Lecturer",
  teaching_assistant: "Teaching Assistant",
};

export const FacultyProfileSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  full_name: z.string().min(1),
  role: FacultyRoleSchema,
  department: z.string().min(1),
  institution: z.string().min(1),
  auth_provider: z.enum(["supabase", "demo"]),
});
export type FacultyProfile = z.infer<typeof FacultyProfileSchema>;

export const SignInRequestSchema = z.object({
  email: z.string().email("Enter a valid university email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});
export type SignInRequest = z.infer<typeof SignInRequestSchema>;

export const SignUpRequestSchema = z.object({
  email: z.string().email("Enter a valid university email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  full_name: z.string().min(2, "Enter your full name").max(120),
  role: FacultyRoleSchema,
  department: z.string().min(2, "Enter your department").max(100),
  institution: z.string().min(2, "Enter your university or college").max(140),
});
export type SignUpRequest = z.infer<typeof SignUpRequestSchema>;

// ---------------------------------------------------------------------------
// USP: Rubric Ripple — Live Calibration & Bulk Re-Sync Contracts
// ---------------------------------------------------------------------------

export const CalibrationEventSchema = z.object({
  id: z.string().min(1),
  exam_id: z.string().min(1),
  question_id: z.string().min(1),
  question_number: z.number().int().positive(),
  rubric_id: z.string().min(1),
  rubric_text: z.string(),
  source_answer_id: z.string().nullable(),
  note: z.string(),
  previous_awarded: z.number().nullable(),
  new_awarded: z.number().finite().min(0),
  affected_count: z.number().int().nonnegative(),
  created_by_name: z.string(),
  created_at: z.string(),
});
export type CalibrationEvent = z.infer<typeof CalibrationEventSchema>;

export const CalibrationPreviewRequestSchema = z.object({
  question_id: z.string().min(1),
  rubric_id: z.string().min(1),
  source_answer_id: z.string().min(1),
  new_awarded: z.number().finite().min(0).multipleOf(0.5),
});
export type CalibrationPreviewRequest = z.infer<typeof CalibrationPreviewRequestSchema>;

export const CalibrationCandidateSchema = z.object({
  answer_id: z.string(),
  student_id: z.string(),
  student_name: z.string(),
  roll_no: z.string(),
  review_status: ReviewStatusSchema,
  similarity: z.number().min(0).max(1),
  transcript_excerpt: z.string(),
  current_rubric_awarded: z.number(),
  proposed_rubric_awarded: z.number(),
  current_total: z.number(),
  proposed_total: z.number(),
  delta: z.number(),
  recommended: z.boolean(),
});
export type CalibrationCandidate = z.infer<typeof CalibrationCandidateSchema>;

export const CalibrationPreviewResponseSchema = z.object({
  question_id: z.string(),
  question_number: z.number().int().positive(),
  rubric_id: z.string(),
  rubric_text: z.string(),
  rubric_max_marks: z.number(),
  source_answer_id: z.string(),
  source_student_name: z.string(),
  previous_awarded: z.number(),
  new_awarded: z.number(),
  candidates: z.array(CalibrationCandidateSchema),
});
export type CalibrationPreviewResponse = z.infer<typeof CalibrationPreviewResponseSchema>;

export const CalibrationApplyRequestSchema = z.object({
  question_id: z.string().min(1),
  rubric_id: z.string().min(1),
  source_answer_id: z.string().min(1),
  new_awarded: z.number().finite().min(0).multipleOf(0.5),
  target_answer_ids: z.array(z.string().min(1)).min(1, "Select at least one script to calibrate"),
  note: z.string().max(240).default(""),
});
export type CalibrationApplyRequest = z.infer<typeof CalibrationApplyRequestSchema>;

export const AnswerClusterSchema = z.object({
  cluster_key: z.string(),
  label: z.string(),
  student_count: z.number().int().nonnegative(),
  avg_marks: z.number(),
  missed_rubric_ids: z.array(z.string()),
  sample_students: z.array(
    z.object({
      student_id: z.string(),
      name: z.string(),
      roll_no: z.string(),
      marks: z.number(),
    }),
  ),
});
export type AnswerCluster = z.infer<typeof AnswerClusterSchema>;

export const CalibrationSummarySchema = z.object({
  consistency_score: z.number().min(0).max(100),
  calibrated_answers: z.number().int().nonnegative(),
  total_events: z.number().int().nonnegative(),
  clusters_by_question: z.array(
    z.object({
      question_id: z.string(),
      question_number: z.number().int().positive(),
      topic: z.string(),
      clusters: z.array(AnswerClusterSchema),
    }),
  ),
  events: z.array(CalibrationEventSchema),
});
export type CalibrationSummary = z.infer<typeof CalibrationSummarySchema>;

// ---------------------------------------------------------------------------
// Live Try-Demo Instant Answer Sheet Evaluation Contracts
// (Aligned with IJSREM Vol. 09 Issue 02 Feb-2025 Framework + Chunked PDFs)
// ---------------------------------------------------------------------------

export const AnswerClassSchema = z.enum([
  "Correct Answer",
  "Partial Answer",
  "Incorrect Answer",
  "Unanswered",
]);
export type AnswerClass = z.infer<typeof AnswerClassSchema>;

export const InstantAnalyzeRequestSchema = z
  .object({
    images: z
      .array(
        z.object({
          mimeType: z.string().min(1),
          dataBase64: z.string().min(1),
          pageNo: z.number().int().positive(),
        }),
      )
      .min(1, "Student Answer Sheet is required (upload at least 1 page)")
      .max(100, "Send up to 100 pages per batch (larger PDFs stream in automatic batches)"),
    question_images: z
      .array(
        z.object({
          mimeType: z.string().min(1),
          dataBase64: z.string().min(1),
          pageNo: z.number().int().positive(),
        }),
      )
      .max(50, "Up to 50 question paper pages per request")
      .optional(),
    question_paper_text: z.string().max(12000).optional(),
    answer_key_text: z.string().max(12000).optional(),
    subject: z.string().max(100).optional(),
    question_hint: z.string().max(600).optional(),
    max_marks_per_question: z.number().finite().positive().max(100).optional(),
    preprocessing_applied: z.boolean().optional(),
    is_sample_fixture: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const hasQuestionImages = Boolean(data.question_images && data.question_images.length > 0);
    const hasQuestionText = Boolean(data.question_paper_text && data.question_paper_text.trim().length > 0);
    if (!hasQuestionImages && !hasQuestionText && !data.is_sample_fixture) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Both Question Paper and Student Answer Sheet are required before evaluation.",
        path: ["question_images"],
      });
    }
  });
export type InstantAnalyzeRequest = z.infer<typeof InstantAnalyzeRequestSchema>;

export const InstantRubricItemSchema = z.object({
  criterion: z.string().min(1),
  max_marks: z.number().finite().positive(),
  awarded: z.number().finite().min(0),
  evidence: z.string(),
});

export const InstantQuestionResultSchema = z.object({
  question_number: z.number().int().positive(),
  detected_topic: z.string().min(1),
  question_summary: z.string().min(1),
  student_transcript: z.string(),
  legibility: z.number().finite().min(0).max(1),
  confidence: z.number().finite().min(0).max(1),
  page_refs: z.array(z.number().int().positive()),
  max_marks: z.number().finite().positive(),
  awarded_marks: z.number().finite().min(0),
  // IJSREM 2025 framework evaluation fields
  answer_class: AnswerClassSchema,
  semantic_similarity_pct: z.number().finite().min(0).max(100),
  matched_keywords: z.array(z.string()),
  missing_keywords: z.array(z.string()),
  token_count: z.number().int().nonnegative(),
  rubric_breakdown: z.array(InstantRubricItemSchema).min(1),
  accurate_answer: z.string().min(1),
  detailed_explanation: z.string().min(1),
  strengths: z.array(z.string()),
  missing_or_incorrect: z.array(z.string()),
  improvement_tip: z.string(),
});
export type InstantQuestionResult = z.infer<typeof InstantQuestionResultSchema>;

export const InstantAnalysisAiOutputSchema = z.object({
  detected_subject: z.string().min(1),
  student_name_detected: z.string().nullable(),
  student_roll_detected: z.string().nullable(),
  question_paper_used: z.boolean(),
  overall_summary: z.string().min(1),
  questions: z.array(InstantQuestionResultSchema).min(1),
});
export type InstantAnalysisAiOutput = z.infer<typeof InstantAnalysisAiOutputSchema>;

export const InstantAnalyzeResponseSchema = InstantAnalysisAiOutputSchema.extend({
  analysis_mode: z.enum(["gemini_live", "sample_fixture"]),
  model_used: z.string(),
  latency_ms: z.number().int().nonnegative(),
  total_awarded: z.number().finite().min(0),
  total_max: z.number().finite().positive(),
  percentage: z.number().finite().min(0).max(100),
  flags_summary: z.array(z.string()),
  preprocessing_applied: z.boolean(),
  class_counts: z.object({
    correct: z.number().int().nonnegative(),
    partial: z.number().int().nonnegative(),
    incorrect: z.number().int().nonnegative(),
    unanswered: z.number().int().nonnegative(),
  }),
});
export type InstantAnalyzeResponse = z.infer<typeof InstantAnalyzeResponseSchema>;

// ---------------------------------------------------------------------------
// Bulk Packet Auto-Splitter Contracts (Multi-Student PDF → Student Packets)
// ---------------------------------------------------------------------------

export const PacketPageMetaSchema = z.object({
  page_no: z.number().int().positive(),
  is_new_student: z.boolean(),
  detected_name: z.string().nullable(),
  detected_roll_no: z.string().nullable(),
  confidence: z.number().finite().min(0).max(1),
});
export type PacketPageMeta = z.infer<typeof PacketPageMetaSchema>;

export const PacketSplitAiOutputSchema = z.object({
  pages: z.array(PacketPageMetaSchema).min(1),
});
export type PacketSplitAiOutput = z.infer<typeof PacketSplitAiOutputSchema>;

export const PacketGroupSchema = z.object({
  group_id: z.string(),
  name: z.string().min(1),
  roll_no: z.string().min(1),
  page_nos: z.array(z.number().int().positive()).min(1),
  confidence: z.number().finite().min(0).max(1),
});
export type PacketGroup = z.infer<typeof PacketGroupSchema>;

export const PacketSplitRequestSchema = z.object({
  images: z
    .array(
      z.object({
        page_no: z.number().int().positive(),
        mimeType: z.string().min(1),
        dataBase64: z.string().min(1),
      }),
    )
    .min(1)
    .max(1000),
  pages_per_student_hint: z.number().int().positive().max(100).optional(),
});
export type PacketSplitRequest = z.infer<typeof PacketSplitRequestSchema>;

export const PacketSplitResponseSchema = z.object({
  mode: z.enum(["gemini_live", "heuristic_preview"]),
  total_pages: z.number().int().positive(),
  groups: z.array(PacketGroupSchema).min(1),
});
export type PacketSplitResponse = z.infer<typeof PacketSplitResponseSchema>;

// ---------------------------------------------------------------------------
// Dual Metric Honesty Card Contracts (MAE + Flag Recall)
// ---------------------------------------------------------------------------

export const EvalMetricsSchema = z.object({
  compared_count: z.number().int().nonnegative(),
  mae: z.number().finite().nonnegative(),
  within_half_pct: z.number().finite().min(0).max(100),
  big_disagreements: z.number().int().nonnegative(),
  big_disagreements_flagged: z.number().int().nonnegative(),
  flag_recall_pct: z.number().finite().min(0).max(100),
  teacher_edit_rate_pct: z.number().finite().min(0).max(100),
  // IJSREM 2025 4-class evaluation metrics (Accuracy, Precision, Recall, F1)
  classification_accuracy_pct: z.number().finite().min(0).max(100).optional(),
  macro_precision_pct: z.number().finite().min(0).max(100).optional(),
  macro_recall_pct: z.number().finite().min(0).max(100).optional(),
  macro_f1_pct: z.number().finite().min(0).max(100).optional(),
  source: z.enum(["teacher_approved", "csv_upload"]),
});
export type EvalMetrics = z.infer<typeof EvalMetricsSchema>;



