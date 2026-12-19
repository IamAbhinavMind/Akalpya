import { describe, expect, it } from "vitest";
import {
  classifyAnswerScore,
  computeDualEvalMetrics,
  computeFourClassMetrics,
  groupPagesIntoPackets,
} from "./eval";

describe("groupPagesIntoPackets", () => {
  it("splits multi-student pages strictly at detected cover headers without losing any page", () => {
    const groups = groupPagesIntoPackets([
      { page_no: 1, is_new_student: true, detected_name: "Ananya Sharma", detected_roll_no: "24CS01", confidence: 0.94 },
      { page_no: 2, is_new_student: false, detected_name: null, detected_roll_no: null, confidence: 0.91 },
      { page_no: 3, is_new_student: true, detected_name: "Rohan Kumar", detected_roll_no: "24CS02", confidence: 0.88 },
      { page_no: 4, is_new_student: false, detected_name: null, detected_roll_no: null, confidence: 0.82 },
      { page_no: 5, is_new_student: true, detected_name: null, detected_roll_no: null, confidence: 0.6 },
    ]);

    expect(groups).toHaveLength(3);
    expect(groups[0]?.name).toBe("Ananya Sharma");
    expect(groups[0]?.page_nos).toEqual([1, 2]);
    expect(groups[1]?.roll_no).toBe("24CS02");
    expect(groups[1]?.page_nos).toEqual([3, 4]);
    expect(groups[2]?.name).toBe("Student 3");
    expect(groups[2]?.page_nos).toEqual([5]);
  });
});

describe("computeDualEvalMetrics", () => {
  it("computes MAE, within-0.5%, flag recall, and edit rate accurately", () => {
    const metrics = computeDualEvalMetrics([
      { marks_ai: 4, marks_teacher: 4, flagged: false },
      { marks_ai: 3.5, marks_teacher: 4, flagged: false },
      { marks_ai: 2, marks_teacher: 4, flagged: true }, // big miss caught!
      { marks_ai: 1, marks_teacher: 2.5, flagged: false }, // big miss missed
    ]);

    expect(metrics.compared_count).toBe(4);
    expect(metrics.mae).toBe(1);
    expect(metrics.within_half_pct).toBe(50);
    expect(metrics.big_disagreements).toBe(2);
    expect(metrics.big_disagreements_flagged).toBe(1);
    expect(metrics.flag_recall_pct).toBe(50);
    expect(metrics.teacher_edit_rate_pct).toBe(75);
    expect(metrics.macro_f1_pct).toBeDefined();
  });

  it("classifies answers into 4 IJSREM classes and computes macro precision/recall/F1", () => {
    expect(classifyAnswerScore(5, 5, true)).toBe("Correct Answer");
    expect(classifyAnswerScore(3, 5, true)).toBe("Partial Answer");
    expect(classifyAnswerScore(1, 5, true)).toBe("Incorrect Answer");
    expect(classifyAnswerScore(0, 5, false)).toBe("Unanswered");

    const four = computeFourClassMetrics([
      { predicted: "Correct Answer", actual: "Correct Answer" },
      { predicted: "Partial Answer", actual: "Partial Answer" },
      { predicted: "Incorrect Answer", actual: "Partial Answer" },
    ]);
    expect(four.accuracy_pct).toBeCloseTo(66.7, 1);
    expect(four.f1_pct).toBeGreaterThan(0);
  });
});
