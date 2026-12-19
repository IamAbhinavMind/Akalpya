import type {
  Answer,
  Question,
  SimilarityPair,
  Student,
} from "@/lib/contracts";

export function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

/**
 * Deterministic local embedding used ONLY as an offline fixture fallback
 * in DEMO_MODE when real Gemini embeddings are not stored.
 * Uses hashed words and 3-char n-grams projected onto a normalized vector.
 */
export function buildLocalEmbedding(text: string, dimensions = 128): number[] {
  const vec = new Array<number>(dimensions).fill(0);
  const normalized = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) return vec;

  const tokens = normalized.split(" ");
  const features: Array<{ key: string; weight: number }> = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i] ?? "";
    if (tok.length >= 2) {
      features.push({ key: `w:${tok}`, weight: 1.5 });
    }
    if (i + 1 < tokens.length) {
      features.push({ key: `b:${tok}_${tokens[i + 1] ?? ""}`, weight: 2.0 });
    }
  }

  for (const feat of features) {
    let h = 2166136261;
    for (let i = 0; i < feat.key.length; i++) {
      h ^= feat.key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = (h >>> 0) % dimensions;
    vec[idx] = (vec[idx] ?? 0) + feat.weight;
  }

  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm);
  if (norm === 0) return vec;
  return vec.map((v) => v / norm);
}

export interface FindSimilarPairsInput {
  questions: Question[];
  students: Student[];
  answers: Answer[];
  threshold?: number;
  minWords?: number;
  modelEmbeddings?: Map<string, number[]>;
}

/**
 * Per question, compares every pair of students with embeddings and >= minWords.
 * Returns each flagged pair along with each student's similarity to the model answer
 * (PRD §6.6).
 */
export function findSimilarPairs({
  questions,
  students,
  answers,
  threshold = 0.92,
  minWords = 25,
  modelEmbeddings,
}: FindSimilarPairsInput): SimilarityPair[] {
  const studentMap = new Map<string, Student>();
  for (const s of students) studentMap.set(s.id, s);

  const answersByQuestion = new Map<string, Answer[]>();
  for (const ans of answers) {
    if (!ans.attempted) continue;
    if (wordCount(ans.transcript) < minWords) continue;
    if (!ans.embedding || ans.embedding.length === 0) continue;
    const list = answersByQuestion.get(ans.question_id) ?? [];
    list.push(ans);
    answersByQuestion.set(ans.question_id, list);
  }

  const pairs: SimilarityPair[] = [];

  for (const q of questions) {
    const qAnswers = answersByQuestion.get(q.id) ?? [];
    if (qAnswers.length < 2) continue;

    const firstDim = qAnswers[0]?.embedding?.length ?? 0;
    const modelVec =
      modelEmbeddings?.get(q.id) ?? buildLocalEmbedding(q.model_answer, firstDim);

    for (let i = 0; i < qAnswers.length; i++) {
      for (let j = i + 1; j < qAnswers.length; j++) {
        const a = qAnswers[i];
        const b = qAnswers[j];
        if (!a || !b || !a.embedding || !b.embedding) continue;
        if (a.student_id === b.student_id) continue;

        const sim = cosineSimilarity(a.embedding, b.embedding);
        if (sim < threshold) continue;

        const studentA = studentMap.get(a.student_id);
        const studentB = studentMap.get(b.student_id);
        if (!studentA || !studentB) continue;

        const modelSimA =
          modelVec.length === a.embedding.length
            ? cosineSimilarity(a.embedding, modelVec)
            : 0;
        const modelSimB =
          modelVec.length === b.embedding.length
            ? cosineSimilarity(b.embedding, modelVec)
            : 0;

        pairs.push({
          question_id: q.id,
          question_number: q.number,
          question_topic: q.topic,
          student_a: {
            id: studentA.id,
            name: studentA.name,
            roll_no: studentA.roll_no,
            answer_id: a.id,
            transcript: a.transcript,
            model_similarity: Math.round(modelSimA * 1000) / 1000,
          },
          student_b: {
            id: studentB.id,
            name: studentB.name,
            roll_no: studentB.roll_no,
            answer_id: b.id,
            transcript: b.transcript,
            model_similarity: Math.round(modelSimB * 1000) / 1000,
          },
          similarity: Math.round(sim * 1000) / 1000,
        });
      }
    }
  }

  return pairs.sort((a, b) => b.similarity - a.similarity);
}
