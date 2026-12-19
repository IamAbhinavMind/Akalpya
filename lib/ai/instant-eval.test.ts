import { describe, expect, it } from "vitest";
import {
  analyzeInstantAnswerSheet,
  MissingGeminiKeyError,
} from "./instant-eval";

describe("analyzeInstantAnswerSheet anti-hallucination guard", () => {
  it("refuses to fabricate dummy Photosynthesis output for real uploads when GEMINI_API_KEY is missing", async () => {
    const original = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      await expect(
        analyzeInstantAnswerSheet({
          studentImages: [{ pageNo: 1, mimeType: "image/jpeg", dataBase64: "abc" }],
          isSampleFixture: false,
        }),
      ).rejects.toBeInstanceOf(MissingGeminiKeyError);
    } finally {
      if (original !== undefined) process.env.GEMINI_API_KEY = original;
    }
  });

  it("allows explicit built-in sample fixture mode when requested", async () => {
    const original = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const res = await analyzeInstantAnswerSheet({
        studentImages: [{ pageNo: 1, mimeType: "image/jpeg", dataBase64: "abc" }],
        isSampleFixture: true,
        maxMarksPerQuestion: 5,
      });
      expect(res.analysis_mode).toBe("sample_fixture");
      expect(res.total_max).toBe(5);
    } finally {
      if (original !== undefined) process.env.GEMINI_API_KEY = original;
    }
  });
});
