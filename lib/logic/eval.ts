import type {
  Answer,
  AnswerClass,
  EvalMetrics,
  PacketGroup,
  PacketPageMeta,
} from "@/lib/contracts";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Classifies a score into the 4 canonical IJSREM (Feb 2025) framework classes:
 * Correct Answer | Partial Answer | Incorrect Answer | Unanswered
 */
export function classifyAnswerScore(
  awarded: number,
  maxMarks: number,
  attempted = true,
): AnswerClass {
  if (!attempted) return "Unanswered";
  if (maxMarks <= 0) return "Incorrect Answer";
  const pct = awarded / maxMarks;
  if (pct >= 0.85) return "Correct Answer";
  if (pct >= 0.35) return "Partial Answer";
  return "Incorrect Answer";
}

/**
 * Computes macro Precision, Recall, F1, and Accuracy across the 4 IJSREM classes.
 */
export function computeFourClassMetrics(
  pairs: Array<{ predicted: AnswerClass; actual: AnswerClass }>,
): {
  accuracy_pct: number;
  precision_pct: number;
  recall_pct: number;
  f1_pct: number;
} {
  if (pairs.length === 0) {
    return { accuracy_pct: 100, precision_pct: 100, recall_pct: 100, f1_pct: 100 };
  }

  const classes: AnswerClass[] = [
    "Correct Answer",
    "Partial Answer",
    "Incorrect Answer",
    "Unanswered",
  ];
  const exactMatches = pairs.filter((p) => p.predicted === p.actual).length;
  const accuracy = (exactMatches / pairs.length) * 100;

  let precisionSum = 0;
  let recallSum = 0;
  let f1Sum = 0;
  let activeClasses = 0;

  for (const cls of classes) {
    const tp = pairs.filter((p) => p.predicted === cls && p.actual === cls).length;
    const fp = pairs.filter((p) => p.predicted === cls && p.actual !== cls).length;
    const fn = pairs.filter((p) => p.predicted !== cls && p.actual === cls).length;
    if (tp + fp + fn === 0) continue;
    activeClasses += 1;
    const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
    const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
    precisionSum += prec;
    recallSum += rec;
    f1Sum += f1;
  }

  const denom = Math.max(1, activeClasses);
  return {
    accuracy_pct: round1(accuracy),
    precision_pct: round1((precisionSum / denom) * 100),
    recall_pct: round1((recallSum / denom) * 100),
    f1_pct: round1((f1Sum / denom) * 100),
  };
}

/**
 * Pure function grouping detected page boundary headers into student packets.
 * Always guarantees every page is assigned in order with no lost pages.
 */
export function groupPagesIntoPackets(pages: PacketPageMeta[]): PacketGroup[] {
  if (pages.length === 0) return [];
  const sorted = [...pages].sort((a, b) => a.page_no - b.page_no);
  const groups: PacketGroup[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i]!;
    const startNew = i === 0 || p.is_new_student;

    if (startNew) {
      const idx = groups.length + 1;
      groups.push({
        group_id: `pkt-${idx}`,
        name: p.detected_name?.trim() || `Student ${idx}`,
        roll_no: p.detected_roll_no?.trim() || `AUTO-${String(idx).padStart(2, "0")}`,
        page_nos: [p.page_no],
        confidence: p.confidence,
      });
    } else {
      const current = groups[groups.length - 1]!;
      current.page_nos.push(p.page_no);
      current.confidence = Math.min(current.confidence, p.confidence);
    }
  }

  return groups;
}

/**
 * Computes the Dual Metric Honesty Card (AI vs Teacher MAE & Flag Recall).
 * Works on both:
 *  - Teacher-approved answers stored in the exam (live baseline)
 *  - External blind `teacher_marks.csv` comparisons
 */
export function computeDualEvalMetrics(
  pairs: Array<{
    marks_ai: number | null;
    marks_teacher: number;
    flagged: boolean;
    edited?: boolean;
  }>,
  source: EvalMetrics["source"] = "teacher_approved",
): EvalMetrics {
  const valid = pairs.filter((p) => p.marks_ai !== null);
  if (valid.length === 0) {
    return {
      compared_count: 0,
      mae: 0,
      within_half_pct: 100,
      big_disagreements: 0,
      big_disagreements_flagged: 0,
      flag_recall_pct: 100,
      teacher_edit_rate_pct: 0,
      source,
    };
  }

  let absErrSum = 0;
  let withinHalf = 0;
  let bigDisagreements = 0;
  let bigFlagged = 0;
  let edited = 0;

  for (const p of valid) {
    const ai = p.marks_ai as number;
    const diff = Math.abs(ai - p.marks_teacher);
    absErrSum += diff;
    if (diff <= 0.5) withinHalf += 1;
    if (diff >= 1.0) {
      bigDisagreements += 1;
      if (p.flagged) bigFlagged += 1;
    }
    if (p.edited ?? diff > 0) edited += 1;
  }

  const classPairs = valid.map((p) => ({
    predicted: classifyAnswerScore(p.marks_ai as number, 5, true),
    actual: classifyAnswerScore(p.marks_teacher, 5, true),
  }));
  const clsMetrics = computeFourClassMetrics(classPairs);

  return {
    compared_count: valid.length,
    mae: round2(absErrSum / valid.length),
    within_half_pct: round1((withinHalf / valid.length) * 100),
    big_disagreements: bigDisagreements,
    big_disagreements_flagged: bigFlagged,
    flag_recall_pct:
      bigDisagreements > 0 ? round1((bigFlagged / bigDisagreements) * 100) : 100,
    teacher_edit_rate_pct: round1((edited / valid.length) * 100),
    classification_accuracy_pct: clsMetrics.accuracy_pct,
    macro_precision_pct: clsMetrics.precision_pct,
    macro_recall_pct: clsMetrics.recall_pct,
    macro_f1_pct: clsMetrics.f1_pct,
    source,
  };
}

export function computeEvalFromApprovedAnswers(answers: Answer[]): EvalMetrics {
  const approved = answers.filter(
    (a) => a.review_status === "approved" && a.marks_ai !== null,
  );
  return computeDualEvalMetrics(
    approved.map((a) => ({
      marks_ai: a.marks_ai,
      marks_teacher: a.marks_final ?? a.marks_ai ?? 0,
      flagged: a.flags.length > 0,
      edited: a.marks_final !== null && a.marks_final !== a.marks_ai,
    })),
    "teacher_approved",
  );
}
