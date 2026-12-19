import { describe, expect, it } from "vitest";
import { buildLocalEmbedding, cosineSimilarity, findSimilarPairs } from "./similarity";
import type { Answer, Question, Student } from "@/lib/contracts";

describe("cosineSimilarity", () => {
  it("returns 1 for identical vectors and 0 for orthogonal vectors", () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
    expect(cosineSimilarity([1, 2], [1, 2, 3])).toBe(0);
  });
});

describe("findSimilarPairs", () => {
  const question: Question = {
    id: "q1",
    exam_id: "e1",
    number: 1,
    prompt: "What are enzymes?",
    topic: "Enzymes",
    max_marks: 5,
    model_answer:
      "Enzymes are protein catalysts that accelerate biological reactions by lowering activation energy and binding substrates at the active site before denaturing at extreme temperature or pH.",
    rubric: [{ id: "r1", text: "Defines enzymes", marks: 5 }],
  };

  const students: Student[] = [
    { id: "s1", exam_id: "e1", name: "Rohan", roll_no: "01", status: "ready", error: null, processed_at: null },
    { id: "s2", exam_id: "e1", name: "Kabir", roll_no: "02", status: "ready", error: null, processed_at: null },
    { id: "s3", exam_id: "e1", name: "Short", roll_no: "03", status: "ready", error: null, processed_at: null },
    { id: "s4", exam_id: "e1", name: "Ananya", roll_no: "04", status: "ready", error: null, processed_at: null },
  ];

  const copiedText =
    "Enzymes are biological catalysts composed of proteins that accelerate cellular reactions by dropping the activation energy barrier. Substrates lock into the specific active site, and extreme heat or pH unfolds the protein permanently causing denaturation so the substrate cannot attach.";

  const differentText =
    "A protein catalyst helps living cells finish chemical reactions much faster without getting used up in the process. Every molecule fits one matching pocket, and boiling water ruins its folding permanently.";

  const answers: Answer[] = [
    {
      id: "a1",
      student_id: "s1",
      question_id: "q1",
      attempted: true,
      transcript: copiedText,
      legibility: 0.9,
      page_refs: [1],
      transcript_edited: false,
      grade: null,
      confidence: 0.9,
      marks_ai: 4,
      marks_final: null,
      overridden: false,
      flags: [],
      review_status: "pending",
      embedding: buildLocalEmbedding(copiedText),
    },
    {
      id: "a2",
      student_id: "s2",
      question_id: "q1",
      attempted: true,
      transcript: copiedText,
      legibility: 0.9,
      page_refs: [1],
      transcript_edited: false,
      grade: null,
      confidence: 0.9,
      marks_ai: 4,
      marks_final: null,
      overridden: false,
      flags: [],
      review_status: "pending",
      embedding: buildLocalEmbedding(copiedText),
    },
    {
      id: "a3",
      student_id: "s3",
      question_id: "q1",
      attempted: true,
      transcript: "Enzymes are biological catalysts composed of proteins.",
      legibility: 0.9,
      page_refs: [1],
      transcript_edited: false,
      grade: null,
      confidence: 0.9,
      marks_ai: 1,
      marks_final: null,
      overridden: false,
      flags: [],
      review_status: "pending",
      embedding: buildLocalEmbedding(copiedText),
    },
    {
      id: "a4",
      student_id: "s4",
      question_id: "q1",
      attempted: true,
      transcript: differentText,
      legibility: 0.9,
      page_refs: [1],
      transcript_edited: false,
      grade: null,
      confidence: 0.9,
      marks_ai: 4.5,
      marks_final: null,
      overridden: false,
      flags: [],
      review_status: "pending",
      embedding: buildLocalEmbedding(differentText),
    },
  ];

  it("flags near-identical answers >= 25 words and skips short or distinct answers", () => {
    const pairs = findSimilarPairs({
      questions: [question],
      students,
      answers,
      threshold: 0.92,
      minWords: 25,
    });

    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.student_a.id).toBe("s1");
    expect(pairs[0]?.student_b.id).toBe("s2");
    expect(pairs[0]?.similarity).toBeGreaterThanOrEqual(0.99);
    expect(pairs[0]?.student_a.model_similarity).toBeGreaterThan(0);
  });
});
