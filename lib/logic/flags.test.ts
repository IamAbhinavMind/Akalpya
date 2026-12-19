import { describe, expect, it } from "vitest";
import { computeFlags, countIllegibleTokens, sortReviewQueue } from "./flags";
import type { ReviewAnswerItem } from "@/lib/contracts";

describe("countIllegibleTokens", () => {
  it("counts [illegible] case-insensitively", () => {
    expect(
      countIllegibleTokens("Sun makes [illegible] and [Illegible] in [ILLEGIBLE] leaf"),
    ).toBe(3);
  });
});

describe("computeFlags", () => {
  it("flags low_confidence strictly below threshold edge (0.65)", () => {
    expect(
      computeFlags({
        attempted: true,
        transcript: "clear text",
        legibility: 0.9,
        confidence: 0.64,
        gradingFailed: false,
        maxMarks: 5,
      }),
    ).toEqual(["low_confidence"]);

    expect(
      computeFlags({
        attempted: true,
        transcript: "clear text",
        legibility: 0.9,
        confidence: 0.65,
        gradingFailed: false,
        maxMarks: 5,
      }),
    ).toEqual([]);
  });

  it("flags hard_to_read below legibility edge (0.6) or at >= 3 [illegible] tokens", () => {
    expect(
      computeFlags({
        attempted: true,
        transcript: "clean words",
        legibility: 0.59,
        confidence: 0.9,
        gradingFailed: false,
        maxMarks: 5,
      }),
    ).toEqual(["hard_to_read"]);

    expect(
      computeFlags({
        attempted: true,
        transcript: "one [illegible] two [illegible] three [illegible]",
        legibility: 0.85,
        confidence: 0.9,
        gradingFailed: false,
        maxMarks: 5,
      }),
    ).toEqual(["hard_to_read"]);

    expect(
      computeFlags({
        attempted: true,
        transcript: "one [illegible] two [illegible]",
        legibility: 0.6,
        confidence: 0.9,
        gradingFailed: false,
        maxMarks: 5,
      }),
    ).toEqual([]);
  });

  it("flags not_found for unattempted answers worth marks", () => {
    expect(
      computeFlags({
        attempted: false,
        transcript: "",
        legibility: 1,
        confidence: 1,
        gradingFailed: false,
        maxMarks: 5,
      }),
    ).toEqual(["not_found"]);
  });

  it("flags grading_failed without duplicating low_confidence", () => {
    expect(
      computeFlags({
        attempted: true,
        transcript: "some answer",
        legibility: 0.8,
        confidence: null,
        gradingFailed: true,
        maxMarks: 5,
      }),
    ).toEqual(["grading_failed"]);
  });
});

describe("sortReviewQueue", () => {
  it("puts flagged answers first, then lowest confidence, then roll no and question", () => {
    const base: Omit<
      ReviewAnswerItem,
      "id" | "flags" | "confidence" | "student_roll_no" | "question_number"
    > = {
      student_id: "s1",
      question_id: "q1",
      attempted: true,
      transcript: "hi",
      legibility: 0.8,
      page_refs: [1],
      transcript_edited: false,
      grade: null,
      marks_ai: 3,
      marks_final: null,
      overridden: false,
      review_status: "pending",
      student_name: "Test",
      similar_peers: [],
    };

    const sorted = sortReviewQueue([
      { ...base, id: "unflagged-high", flags: [], confidence: 0.95, student_roll_no: "01", question_number: 1 },
      { ...base, id: "flagged-med", flags: ["hard_to_read"], confidence: 0.7, student_roll_no: "02", question_number: 1 },
      { ...base, id: "flagged-low", flags: ["low_confidence"], confidence: 0.4, student_roll_no: "03", question_number: 2 },
      { ...base, id: "unflagged-low", flags: [], confidence: 0.72, student_roll_no: "01", question_number: 2 },
    ]);

    expect(sorted.map((i) => i.id)).toEqual([
      "flagged-low",
      "flagged-med",
      "unflagged-low",
      "unflagged-high",
    ]);
  });
});
