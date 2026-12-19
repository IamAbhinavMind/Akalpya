import { describe, expect, it } from "vitest";
import {
  computeMarksFromGrade,
  computeMarksHash,
  computeMissingPoints,
  effectiveMarks,
  isOverridden,
} from "./marks";
import { GradeSchema, TranscriptionSchema } from "@/lib/contracts";
import type { RubricPoint } from "@/lib/contracts";

const rubric: RubricPoint[] = [
  { id: "r1", text: "States definition", marks: 2 },
  { id: "r2", text: "Writes balanced equation", marks: 1.5 },
  { id: "r3", text: "Gives example", marks: 1.5 },
];

describe("computeMarksFromGrade", () => {
  it("sums partial credit accurately in code", () => {
    const total = computeMarksFromGrade(
      {
        rubric_scores: [
          { rubric_id: "r1", awarded: 1.5, evidence: "defined well" },
          { rubric_id: "r2", awarded: 1, evidence: "equation mostly right" },
          { rubric_id: "r3", awarded: 0.5, evidence: "partial" },
        ],
      },
      rubric,
      5,
    );
    expect(total).toBe(3);
  });

  it("clamps per-point awarded values and total to max marks", () => {
    const total = computeMarksFromGrade(
      {
        rubric_scores: [
          { rubric_id: "r1", awarded: 5, evidence: "over awarded" },
          { rubric_id: "r2", awarded: -1, evidence: "negative" },
          { rubric_id: "r3", awarded: 1.5, evidence: "full" },
        ],
      },
      rubric,
      5,
    );
    expect(total).toBe(3.5);
  });

  it("ignores unknown rubric ids and handles duplicate ids", () => {
    const total = computeMarksFromGrade(
      {
        rubric_scores: [
          { rubric_id: "unknown-id", awarded: 3, evidence: "hallucinated" },
          { rubric_id: "r1", awarded: 1, evidence: "first" },
          { rubric_id: "r1", awarded: 2, evidence: "updated" },
        ],
      },
      rubric,
      5,
    );
    expect(total).toBe(2);
  });

  it("respects maxMarks clamp even if rubric exceeds maxMarks", () => {
    const total = computeMarksFromGrade(
      {
        rubric_scores: [
          { rubric_id: "r1", awarded: 2, evidence: "ok" },
          { rubric_id: "r2", awarded: 1.5, evidence: "ok" },
          { rubric_id: "r3", awarded: 1.5, evidence: "ok" },
        ],
      },
      rubric,
      4,
    );
    expect(total).toBe(4);
  });
});

describe("computeMissingPoints", () => {
  it("returns points where awarded < marks or omitted", () => {
    const missing = computeMissingPoints(
      {
        rubric_scores: [
          { rubric_id: "r1", awarded: 2, evidence: "ok" },
          { rubric_id: "r2", awarded: 1, evidence: "partial" },
        ],
        reasoning: "Missing full equation and example.",
        confidence: 0.8,
      },
      rubric,
    );
    expect(missing.map((m) => m.id)).toEqual(["r2", "r3"]);
  });

  it("returns all points when grade is null", () => {
    expect(computeMissingPoints(null, rubric).length).toBe(3);
  });
});

describe("effectiveMarks & isOverridden & computeMarksHash", () => {
  it("prefers marks_final over marks_ai", () => {
    expect(effectiveMarks({ marks_ai: 3, marks_final: 4 })).toBe(4);
    expect(effectiveMarks({ marks_ai: 3, marks_final: null })).toBe(3);
    expect(effectiveMarks({ marks_ai: null, marks_final: null })).toBe(0);
  });

  it("flags overridden only when marks_final differs from rubric sum", () => {
    const grade = {
      rubric_scores: [
        { rubric_id: "r1", awarded: 2, evidence: "a" },
        { rubric_id: "r2", awarded: 1, evidence: "b" },
      ],
      reasoning: "ok",
      confidence: 0.9,
    };
    expect(isOverridden(3, grade, rubric, 5, 3)).toBe(false);
    expect(isOverridden(3.5, grade, rubric, 5, 3)).toBe(true);
    expect(isOverridden(null, grade, rubric, 5, 3)).toBe(false);
  });

  it("changes hash when marks or review status change", () => {
    const h1 = computeMarksHash([
      { question_id: "q1", marks_ai: 3, marks_final: null, review_status: "pending" },
    ]);
    const h2 = computeMarksHash([
      { question_id: "q1", marks_ai: 3, marks_final: 4, review_status: "approved" },
    ]);
    expect(h1).not.toBe(h2);
  });
});

describe("Zod rejection of malformed model outputs", () => {
  it("rejects grade with out-of-range confidence", () => {
    const bad = GradeSchema.safeParse({
      rubric_scores: [{ rubric_id: "r1", awarded: 1, evidence: "ok" }],
      reasoning: "Good",
      confidence: 1.4,
    });
    expect(bad.success).toBe(false);
  });

  it("rejects grade with negative awarded score", () => {
    const bad = GradeSchema.safeParse({
      rubric_scores: [{ rubric_id: "r1", awarded: -0.5, evidence: "" }],
      reasoning: "Bad",
      confidence: 0.5,
    });
    expect(bad.success).toBe(false);
  });

  it("rejects transcription with legibility > 1 or zero page_ref", () => {
    const bad = TranscriptionSchema.safeParse({
      answers: [
        {
          question_number: 1,
          attempted: true,
          transcript: "hello",
          legibility: 1.2,
          page_refs: [0],
        },
      ],
    });
    expect(bad.success).toBe(false);
  });
});
