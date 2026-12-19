import { describe, expect, it } from "vitest";
import { computeInsights } from "./analytics";
import type { Answer, Question, Student } from "@/lib/contracts";

describe("computeInsights", () => {
  const questions: Question[] = [
    {
      id: "q1",
      exam_id: "e1",
      number: 1,
      prompt: "Q1",
      topic: "Photosynthesis",
      max_marks: 5,
      model_answer: "Model 1",
      rubric: [{ id: "r1", text: "Equation", marks: 5 }],
    },
    {
      id: "q2",
      exam_id: "e1",
      number: 2,
      prompt: "Q2",
      topic: "Nitrogen Cycle",
      max_marks: 5,
      model_answer: "Model 2",
      rubric: [{ id: "r2", text: "Nitrification", marks: 5 }],
    },
  ];

  const students: Student[] = [
    { id: "s1", exam_id: "e1", name: "Ananya", roll_no: "01", status: "ready", error: null, processed_at: null },
    { id: "s2", exam_id: "e1", name: "Rohan", roll_no: "02", status: "ready", error: null, processed_at: null },
  ];

  const answers: Answer[] = [
    {
      id: "a1",
      student_id: "s1",
      question_id: "q1",
      attempted: true,
      transcript: "ans",
      legibility: 0.9,
      page_refs: [1],
      transcript_edited: false,
      grade: {
        rubric_scores: [{ rubric_id: "r1", awarded: 5, evidence: "ok" }],
        reasoning: "good",
        confidence: 0.9,
      },
      confidence: 0.9,
      marks_ai: 5,
      marks_final: 5,
      overridden: false,
      flags: [],
      review_status: "approved",
      embedding: null,
    },
    {
      id: "a2",
      student_id: "s1",
      question_id: "q2",
      attempted: true,
      transcript: "ans",
      legibility: 0.9,
      page_refs: [1],
      transcript_edited: false,
      grade: {
        rubric_scores: [{ rubric_id: "r2", awarded: 2, evidence: "partial" }],
        reasoning: "missed",
        confidence: 0.8,
      },
      confidence: 0.8,
      marks_ai: 2,
      marks_final: 4, // teacher overrode to 4
      overridden: true,
      flags: [],
      review_status: "approved",
      embedding: null,
    },
    {
      id: "a3",
      student_id: "s2",
      question_id: "q1",
      attempted: true,
      transcript: "ans",
      legibility: 0.9,
      page_refs: [1],
      transcript_edited: false,
      grade: {
        rubric_scores: [{ rubric_id: "r1", awarded: 4, evidence: "almost" }],
        reasoning: "good",
        confidence: 0.9,
      },
      confidence: 0.9,
      marks_ai: 4,
      marks_final: null,
      overridden: false,
      flags: [],
      review_status: "pending",
      embedding: null,
    },
    {
      id: "a4",
      student_id: "s2",
      question_id: "q2",
      attempted: true,
      transcript: "ans",
      legibility: 0.9,
      page_refs: [1],
      transcript_edited: false,
      grade: {
        rubric_scores: [{ rubric_id: "r2", awarded: 1, evidence: "weak" }],
        reasoning: "missed",
        confidence: 0.8,
      },
      confidence: 0.8,
      marks_ai: 1,
      marks_final: null,
      overridden: false,
      flags: [],
      review_status: "pending",
      embedding: null,
    },
  ];

  it("uses effective marks and excludes overridden answers from most_missed", () => {
    const insights = computeInsights({ questions, students, answers });

    // s1 total = 5 + 4 = 9; s2 total = 4 + 1 = 5
    expect(insights.summary.mean).toBe(7);
    expect(insights.summary.median).toBe(7);
    expect(insights.summary.max).toBe(9);
    expect(insights.summary.min).toBe(5);
    expect(insights.summary.reviewed).toBe(2);
    expect(insights.summary.total_answers).toBe(4);

    // Nitrogen Cycle uses effective marks (4 + 1) / 10 = 50%
    const nitrogen = insights.topics.find((t) => t.topic === "Nitrogen Cycle");
    expect(nitrogen?.avg_pct).toBe(50);
    expect(nitrogen?.weak).toBe(true);
    // s1's answer is overridden, so only s2 is counted in most_missed
    expect(nitrogen?.most_missed).toEqual([
      { text: "Nitrification", missed: 1, of: 1 },
    ]);

    // 10 percentage bins exist
    expect(insights.distribution).toHaveLength(10);
    expect(insights.distribution.reduce((s, b) => s + b.count, 0)).toBe(2);
  });
});
