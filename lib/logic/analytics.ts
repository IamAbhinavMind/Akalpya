import type {
  Answer,
  Insights,
  Question,
  SimilarityPair,
  Student,
} from "@/lib/contracts";
import { clamp, effectiveMarks } from "./marks";

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  const low = sorted[mid - 1] ?? 0;
  const high = sorted[mid] ?? 0;
  return (low + high) / 2;
}

export interface ComputeInsightsInput {
  questions: Question[];
  students: Student[];
  answers: Answer[];
  similarPairs?: SimilarityPair[];
}

/**
 * Computes class analytics strictly from effective marks (PRD §6.7).
 * - A topic is weak when avg_pct < classAvgPct - 10 OR is among the lowest two topics.
 * - `most_missed` counts answers where awarded < point.marks, excluding overridden answers.
 */
export function computeInsights({
  questions,
  students,
  answers,
  similarPairs = [],
}: ComputeInsightsInput): Insights {
  const maxPossible = round1(questions.reduce((sum, q) => sum + q.max_marks, 0));

  const studentIdsWithAnswers = new Set(students.map((s) => s.id));
  const relevantAnswers = answers.filter((a) => studentIdsWithAnswers.has(a.student_id));

  const answersByStudent = new Map<string, Answer[]>();
  const answersByQuestion = new Map<string, Answer[]>();
  for (const ans of relevantAnswers) {
    const sList = answersByStudent.get(ans.student_id) ?? [];
    sList.push(ans);
    answersByStudent.set(ans.student_id, sList);

    const qList = answersByQuestion.get(ans.question_id) ?? [];
    qList.push(ans);
    answersByQuestion.set(ans.question_id, qList);
  }

  // Only include students who have at least one answer in score stats
  const gradedStudents = students.filter(
    (s) => (answersByStudent.get(s.id)?.length ?? 0) > 0,
  );
  const studentTotals = gradedStudents.map((s) => {
    const sAns = answersByStudent.get(s.id) ?? [];
    return round1(sAns.reduce((sum, a) => sum + effectiveMarks(a), 0));
  });

  const mean =
    studentTotals.length > 0
      ? round1(studentTotals.reduce((a, b) => a + b, 0) / studentTotals.length)
      : 0;
  const med = round1(median(studentTotals));
  const max = studentTotals.length > 0 ? Math.max(...studentTotals) : 0;
  const min = studentTotals.length > 0 ? Math.min(...studentTotals) : 0;

  const reviewed = relevantAnswers.filter((a) => a.review_status === "approved").length;

  // 10 percentage bins: 0-9%, 10-19%, ..., 90-100%
  const distribution = Array.from({ length: 10 }, (_, idx) => {
    const low = idx * 10;
    const high = idx === 9 ? 100 : low + 9;
    return { label: `${low}–${high}%`, count: 0 };
  });

  if (maxPossible > 0) {
    for (const total of studentTotals) {
      const pct = clamp((total / maxPossible) * 100, 0, 100);
      const binIdx = Math.min(9, Math.floor(pct / 10));
      const bin = distribution[binIdx];
      if (bin) bin.count += 1;
    }
  }

  // Per-question averages
  const sortedQuestions = [...questions].sort((a, b) => a.number - b.number);
  const perQuestion = sortedQuestions.map((q) => {
    const qAns = answersByQuestion.get(q.id) ?? [];
    const avgMarks =
      qAns.length > 0
        ? round1(qAns.reduce((sum, a) => sum + effectiveMarks(a), 0) / qAns.length)
        : 0;
    const avgPct = q.max_marks > 0 ? round1((avgMarks / q.max_marks) * 100) : 0;
    return {
      number: q.number,
      topic: q.topic,
      avg_pct: avgPct,
      avg_marks: avgMarks,
      max_marks: q.max_marks,
    };
  });

  // Class overall percentage across all answered student totals
  const classAvgPct =
    maxPossible > 0 && studentTotals.length > 0 ? (mean / maxPossible) * 100 : 0;

  // Group questions by topic
  const topicGroups = new Map<string, Question[]>();
  for (const q of sortedQuestions) {
    const list = topicGroups.get(q.topic) ?? [];
    list.push(q);
    topicGroups.set(q.topic, list);
  }

  const rawTopics = Array.from(topicGroups.entries()).map(([topic, tQuestions]) => {
    let earned = 0;
    let possible = 0;
    const missedMap = new Map<string, { text: string; missed: number; of: number }>();

    for (const q of tQuestions) {
      const qAns = answersByQuestion.get(q.id) ?? [];
      for (const a of qAns) {
        earned += effectiveMarks(a);
        possible += q.max_marks;

        // Exclude overridden answers from rubric most_missed counts (PRD §6.7)
        if (!a.overridden && a.grade) {
          const scoreMap = new Map<string, number>();
          for (const sc of a.grade.rubric_scores) {
            scoreMap.set(sc.rubric_id, sc.awarded);
          }
          for (const pt of q.rubric) {
            const key = `${q.id}:${pt.id}`;
            const existing = missedMap.get(key) ?? {
              text: pt.text,
              missed: 0,
              of: 0,
            };
            existing.of += 1;
            const awarded = clamp(scoreMap.get(pt.id) ?? 0, 0, pt.marks);
            if (awarded < pt.marks) {
              existing.missed += 1;
            }
            missedMap.set(key, existing);
          }
        }
      }
    }

    const avgPct = possible > 0 ? round1((earned / possible) * 100) : 0;
    const mostMissed = Array.from(missedMap.values())
      .filter((m) => m.missed > 0)
      .sort((a, b) => b.missed - a.missed || b.of - a.of)
      .slice(0, 4);

    return { topic, avg_pct: avgPct, most_missed: mostMissed };
  });

  // Determine lowest two topics
  const sortedByScore = [...rawTopics].sort((a, b) => a.avg_pct - b.avg_pct);
  const lowestTwo = new Set(
    sortedByScore.slice(0, Math.min(2, sortedByScore.length)).map((t) => t.topic),
  );

  const topics = rawTopics
    .map((t) => ({
      topic: t.topic,
      avg_pct: t.avg_pct,
      weak:
        gradedStudents.length > 0 &&
        (t.avg_pct <= classAvgPct - 10 || lowestTwo.has(t.topic)),
      most_missed: t.most_missed,
    }))
    .sort((a, b) => a.avg_pct - b.avg_pct);

  return {
    summary: {
      students: gradedStudents.length,
      mean,
      median: med,
      max,
      min,
      max_possible: maxPossible,
      reviewed,
      total_answers: relevantAnswers.length,
    },
    distribution,
    per_question: perQuestion,
    topics,
    similar_pairs: similarPairs,
  };
}
