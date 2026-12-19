import { describe, expect, it } from "vitest";
import {
  applyRubricAwardToGrade,
  clusterAnswersForQuestion,
  computeConsistencyScore,
  findCalibrationCandidates,
} from "./calibration";
import { buildLocalEmbedding } from "./similarity";
import type { Answer, Question, Student } from "@/lib/contracts";

const question: Question = {
  id: "q1",
  exam_id: "e1",
  number: 1,
  prompt: "Define osmosis.",
  topic: "Osmosis",
  max_marks: 5,
  model_answer: "Passive movement of water across a semipermeable membrane.",
  rubric: [
    { id: "r1", text: "Names semipermeable membrane", marks: 2 },
    { id: "r2", text: "States water potential gradient", marks: 3 },
  ],
};

const students: Student[] = [
  { id: "s1", exam_id: "e1", name: "Rohan", roll_no: "01", status: "ready", error: null, processed_at: null },
  { id: "s2", exam_id: "e1", name: "Priya", roll_no: "02", status: "ready", error: null, processed_at: null },
  { id: "s3", exam_id: "e1", name: "Ananya", roll_no: "03", status: "ready", error: null, processed_at: null },
];

const t1 = "Water moves through a semipermeable membrane from dilute to concentrated solution passively.";
const t2 = "Movement of water through a semipermeable membrane from dilute solution to concentrated side.";
const t3 = "Water moves across a semipermeable membrane down water potential gradient.";

const answers: Answer[] = [
  {
    id: "a1",
    student_id: "s1",
    question_id: "q1",
    attempted: true,
    transcript: t1,
    legibility: 0.9,
    page_refs: [1],
    transcript_edited: false,
    grade: {
      rubric_scores: [
        { rubric_id: "r1", awarded: 2, evidence: "semipermeable membrane" },
        { rubric_id: "r2", awarded: 1.5, evidence: "dilute to concentrated" },
      ],
      reasoning: "Used dilute to concentrated wording.",
      confidence: 0.85,
    },
    confidence: 0.85,
    marks_ai: 3.5,
    marks_final: null,
    overridden: false,
    flags: [],
    review_status: "pending",
    embedding: buildLocalEmbedding(t1),
  },
  {
    id: "a2",
    student_id: "s2",
    question_id: "q1",
    attempted: true,
    transcript: t2,
    legibility: 0.9,
    page_refs: [1],
    transcript_edited: false,
    grade: {
      rubric_scores: [
        { rubric_id: "r1", awarded: 2, evidence: "semipermeable membrane" },
        { rubric_id: "r2", awarded: 1.5, evidence: "dilute solution to concentrated" },
      ],
      reasoning: "Partial credit for gradient phrasing.",
      confidence: 0.84,
    },
    confidence: 0.84,
    marks_ai: 3.5,
    marks_final: null,
    overridden: false,
    flags: [],
    review_status: "pending",
    embedding: buildLocalEmbedding(t2),
  },
  {
    id: "a3",
    student_id: "s3",
    question_id: "q1",
    attempted: true,
    transcript: t3,
    legibility: 0.95,
    page_refs: [1],
    transcript_edited: false,
    grade: {
      rubric_scores: [
        { rubric_id: "r1", awarded: 2, evidence: "semipermeable membrane" },
        { rubric_id: "r2", awarded: 3, evidence: "water potential gradient" },
      ],
      reasoning: "Full answer.",
      confidence: 0.95,
    },
    confidence: 0.95,
    marks_ai: 5,
    marks_final: 5,
    overridden: false,
    flags: [],
    review_status: "approved",
    embedding: buildLocalEmbedding(t3),
  },
];

describe("Rubric Ripple calibration logic", () => {
  it("updates a single rubric criterion safely and appends note", () => {
    const updated = applyRubricAwardToGrade(answers[0]!.grade, "r2", 3, 3, "Accept dilute→concentrated");
    expect(updated.rubric_scores.find((s) => s.rubric_id === "r2")?.awarded).toBe(3);
    expect(updated.reasoning).toContain("Accept dilute→concentrated");
  });

  it("finds peer candidates where the rubric score differs and skips already matching peers", () => {
    const candidates = findCalibrationCandidates({
      sourceAnswer: answers[0]!,
      allAnswers: answers,
      students,
      question,
      rubricId: "r2",
      newAwarded: 3,
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.student_name).toBe("Priya");
    expect(candidates[0]?.current_total).toBe(3.5);
    expect(candidates[0]?.proposed_total).toBe(5);
    expect(candidates[0]?.delta).toBe(1.5);
  });

  it("clusters answers by rubric outcome pattern", () => {
    const clusters = clusterAnswersForQuestion(answers, students, question);
    expect(clusters).toHaveLength(2);
    expect(clusters[0]?.student_count).toBe(2);
    expect(clusters[0]?.label).toContain("Missed:");
    expect(clusters[1]?.cluster_key).toBe("complete");
  });

  it("penalizes overrides and rewards calibration events in consistency score", () => {
    const baseline = computeConsistencyScore(answers, 0);
    const withOverride = computeConsistencyScore(
      answers.map((a, idx) => (idx === 0 ? { ...a, overridden: true } : a)),
      0,
    );
    const afterRipple = computeConsistencyScore(answers, 2);
    expect(withOverride).toBeLessThan(baseline);
    expect(afterRipple).toBeGreaterThanOrEqual(baseline);
  });
});
