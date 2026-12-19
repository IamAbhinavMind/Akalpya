import { config } from "@/lib/config";
import type { Answer, ExamWithQuestions, SimilarityPair, Student } from "@/lib/contracts";
import { embedTranscripts } from "@/lib/ai/embed";
import { findSimilarPairs, wordCount } from "@/lib/logic/similarity";
import { getRepo } from "@/lib/repo";

/**
 * Recomputes missing embeddings for eligible answers on demand and returns
 * similar-answer pairs with model-answer similarity (PRD §6.6).
 */
export async function computeExamSimilarity(
  exam: ExamWithQuestions,
  students: Student[],
  answers: Answer[],
): Promise<SimilarityPair[]> {
  const repo = getRepo();
  const missing = answers.filter(
    (a) =>
      a.attempted &&
      wordCount(a.transcript) >= config.thresholds.similarityMinWords &&
      (!a.embedding || a.embedding.length === 0),
  );

  let workingAnswers = answers;
  if (missing.length > 0) {
    try {
      const vectors = await embedTranscripts({
        texts: missing.map((a) => a.transcript),
      });
      const updatedMap = new Map<string, number[]>();
      await Promise.all(
        missing.map(async (ans, idx) => {
          const vec = vectors[idx];
          if (!vec || vec.length === 0) return;
          updatedMap.set(ans.id, vec);
          await repo.updateAnswer(ans.id, { embedding: vec });
        }),
      );
      workingAnswers = answers.map((a) => {
        const vec = updatedMap.get(a.id);
        return vec ? { ...a, embedding: vec } : a;
      });
    } catch (err) {
      console.error("On-demand similarity embedding failed:", err);
    }
  }

  return findSimilarPairs({
    questions: exam.questions,
    students,
    answers: workingAnswers,
    threshold: config.thresholds.similarity,
    minWords: config.thresholds.similarityMinWords,
  });
}
