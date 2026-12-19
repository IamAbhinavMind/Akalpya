"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm, useFieldArray, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Sparkle, Trash } from "@phosphor-icons/react";
import { TopBar } from "@/components/shell/TopBar";
import { useToast } from "@/components/providers";
import { ExamInputSchema, type ExamInput } from "@/lib/contracts";

const DRAFT_STORAGE_KEY = "parakh_exam_builder_draft_v1";

function newRubricId() {
  return `r-${Math.random().toString(36).slice(2, 8)}`;
}

const defaultExamValues: ExamInput = {
  title: "",
  subject: "",
  questions: [
    {
      number: 1,
      prompt: "",
      topic: "",
      max_marks: 5,
      model_answer: "",
      rubric: [
        { id: newRubricId(), text: "", marks: 2.5 },
        { id: newRubricId(), text: "", marks: 2.5 },
      ],
    },
  ],
};

function QuestionEditorCard({
  index,
  form,
  canRemove,
  onRemove,
}: {
  index: number;
  form: UseFormReturn<ExamInput>;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const toast = useToast();
  const [drafting, setDrafting] = React.useState(false);

  const rubricArray = useFieldArray({
    control: form.control,
    name: `questions.${index}.rubric`,
  });

  const maxMarks = Number(form.watch(`questions.${index}.max_marks`) || 0);
  const rubricPoints = form.watch(`questions.${index}.rubric`) ?? [];
  const assignedMarks =
    Math.round(rubricPoints.reduce((s, r) => s + Number(r.marks || 0), 0) * 100) / 100;
  const matchesTarget = Math.abs(assignedMarks - maxMarks) < 0.001 && maxMarks > 0;

  async function handleDraftRubric() {
    const prompt = form.getValues(`questions.${index}.prompt`);
    const modelAnswer = form.getValues(`questions.${index}.model_answer`);
    if (prompt.trim().length < 3 || modelAnswer.trim().length < 5) {
      toast.push("Enter a question prompt and model answer before drafting a rubric.", "error");
      return;
    }
    setDrafting(true);
    try {
      const res = await fetch("/api/rubric/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          model_answer: modelAnswer,
          max_marks: maxMarks,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not draft rubric points.");
      }
      const data = (await res.json()) as {
        points: Array<{ text: string; marks: number }>;
      };
      form.setValue(
        `questions.${index}.rubric`,
        data.points.map((p) => ({ id: newRubricId(), text: p.text, marks: p.marks })),
        { shouldValidate: true },
      );
      toast.push("Rubric drafted from model answer. Review and edit as needed.", "success");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Draft failed.", "error");
    } finally {
      setDrafting(false);
    }
  }

  const qErrors = form.formState.errors.questions?.[index];

  return (
    <section className="rounded-sm border border-hairline bg-surface p-5">
      <div className="mb-4 flex items-center justify-between border-b border-hairline pb-3">
        <h2 className="font-serif text-[20px] font-medium text-ink">
          Question {index + 1}
        </h2>
        <div className="flex items-center gap-3">
          <span
            className={`rounded-[2px] border px-2 py-0.5 font-mono text-[12px] tabular-nums ${
              matchesTarget
                ? "border-approved/30 bg-surface text-approved"
                : "border-red-pen/40 bg-warn text-red-pen"
            }`}
          >
            {assignedMarks} of {maxMarks} marks assigned
          </span>
          {canRemove ? (
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove question ${index + 1}`}
              className="rounded-sm p-1 text-ink-muted hover:text-red-pen"
            >
              <Trash size={16} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <label className="flex flex-col gap-1.5 md:col-span-6">
          <span className="text-[12px] font-medium text-ink-muted">Topic</span>
          <input
            {...form.register(`questions.${index}.topic`)}
            placeholder="e.g. Photosynthesis"
            className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
          />
          {qErrors?.topic ? (
            <span className="text-[12px] text-red-pen">{qErrors.topic.message}</span>
          ) : null}
        </label>

        <label className="flex flex-col gap-1.5 md:col-span-3">
          <span className="text-[12px] font-medium text-ink-muted">Max marks</span>
          <input
            type="number"
            step="0.5"
            min="0.5"
            {...form.register(`questions.${index}.max_marks`, { valueAsNumber: true })}
            className="h-9 rounded-sm border border-hairline bg-paper px-3 font-mono text-[14px] text-ink tabular-nums"
          />
          {qErrors?.max_marks ? (
            <span className="text-[12px] text-red-pen">{qErrors.max_marks.message}</span>
          ) : null}
        </label>

        <label className="flex flex-col gap-1.5 md:col-span-12">
          <span className="text-[12px] font-medium text-ink-muted">Question prompt</span>
          <textarea
            rows={2}
            {...form.register(`questions.${index}.prompt`)}
            placeholder="Ask the descriptive question students answered..."
            className="rounded-sm border border-hairline bg-paper px-3 py-2 text-[14px] leading-relaxed text-ink"
          />
          {qErrors?.prompt ? (
            <span className="text-[12px] text-red-pen">{qErrors.prompt.message}</span>
          ) : null}
        </label>

        <label className="flex flex-col gap-1.5 md:col-span-12">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-ink-muted">Model answer</span>
            <button
              type="button"
              onClick={handleDraftRubric}
              disabled={drafting}
              className="inline-flex items-center gap-1.5 rounded-sm border border-hairline bg-paper px-2.5 py-1 text-[12px] font-medium text-ink transition-colors hover:border-red-pen hover:text-red-pen disabled:opacity-60"
            >
              <Sparkle size={13} />
              {drafting ? "Drafting…" : "Draft rubric from model answer"}
            </button>
          </div>
          <textarea
            rows={3}
            {...form.register(`questions.${index}.model_answer`)}
            placeholder="Write the ideal reference answer Parakh should grade against..."
            className="rounded-sm border border-hairline bg-paper px-3 py-2 text-[14px] leading-relaxed text-ink"
          />
          {qErrors?.model_answer ? (
            <span className="text-[12px] text-red-pen">{qErrors.model_answer.message}</span>
          ) : null}
        </label>
      </div>

      {/* Rubric editor */}
      <div className="mt-5 border-t border-hairline pt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
            Rubric points
          </span>
          <button
            type="button"
            onClick={() => rubricArray.append({ id: newRubricId(), text: "", marks: 0.5 })}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-ink hover:text-red-pen"
          >
            <Plus size={13} /> Add point
          </button>
        </div>

        <div className="flex flex-col gap-2">
          {rubricArray.fields.map((field, rIdx) => (
            <div key={field.id} className="flex items-start gap-2">
              <input
                {...form.register(`questions.${index}.rubric.${rIdx}.text`)}
                placeholder={`Criterion ${rIdx + 1}`}
                className="h-9 flex-1 rounded-sm border border-hairline bg-paper px-3 text-[13px] text-ink"
              />
              <input
                type="number"
                step="0.5"
                min="0.5"
                aria-label={`Marks for criterion ${rIdx + 1}`}
                {...form.register(`questions.${index}.rubric.${rIdx}.marks`, {
                  valueAsNumber: true,
                })}
                className="h-9 w-20 rounded-sm border border-hairline bg-paper px-2 text-right font-mono text-[13px] text-ink tabular-nums"
              />
              {rubricArray.fields.length > 1 ? (
                <button
                  type="button"
                  onClick={() => rubricArray.remove(rIdx)}
                  aria-label={`Remove criterion ${rIdx + 1}`}
                  className="mt-2 text-ink-muted hover:text-red-pen"
                >
                  <Trash size={15} />
                </button>
              ) : null}
            </div>
          ))}
        </div>

        {qErrors?.rubric?.message ? (
          <p className="mt-2 text-[12px] text-red-pen">{qErrors.rubric.message}</p>
        ) : null}
      </div>
    </section>
  );
}

export default function NewExamPage() {
  const router = useRouter();
  const toast = useToast();
  const [saving, setSaving] = React.useState(false);

  const form = useForm<ExamInput>({
    resolver: zodResolver(ExamInputSchema),
    defaultValues: defaultExamValues,
    mode: "onChange",
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "questions",
  });

  // Restore draft from localStorage once on mount
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ExamInput;
        if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
          form.reset(parsed);
        }
      }
    } catch {
      // ignore corrupted draft
    }
  }, [form]);

  // Autosave to localStorage
  React.useEffect(() => {
    const sub = form.watch((values) => {
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(values));
      } catch {
        // ignore quota errors
      }
    });
    return () => sub.unsubscribe();
  }, [form]);

  const watchedQuestions = form.watch("questions") ?? [];
  const allRubricsBalanced =
    watchedQuestions.length > 0 &&
    watchedQuestions.every((q) => {
      const sum =
        Math.round((q.rubric ?? []).reduce((s, r) => s + Number(r.marks || 0), 0) * 100) /
        100;
      const target = Math.round(Number(q.max_marks || 0) * 100) / 100;
      return target > 0 && sum === target;
    });

  const totalExamMarks =
    Math.round(
      watchedQuestions.reduce((s, q) => s + Number(q.max_marks || 0), 0) * 100,
    ) / 100;

  async function onSubmit(values: ExamInput) {
    setSaving(true);
    try {
      const normalized: ExamInput = {
        ...values,
        questions: values.questions.map((q, idx) => ({ ...q, number: idx + 1 })),
      };
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(normalized),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not save exam.");
      }
      const created = (await res.json()) as { id: string };
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      toast.push("Exam created. Now add students and upload sheets.", "success");
      router.push(`/exams/${created.id}/sheets`);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Save failed.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-paper">
      <TopBar examTitle="New exam" />
      <main className="mx-auto max-w-[920px] px-6 py-8">
        <div className="mb-6 border-b border-hairline pb-4">
          <h1 className="font-serif text-[28px] font-medium text-ink">
            Create an exam
          </h1>
          <p className="mt-1 text-[14px] text-ink-muted">
            Define each question, its model answer, and rubric points. Drafts save automatically in your browser.
          </p>
        </div>

        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
          <section className="grid grid-cols-1 gap-4 rounded-sm border border-hairline bg-surface p-5 md:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-ink-muted">Exam title</span>
              <input
                {...form.register("title")}
                placeholder="e.g. Unit Test 2 — Cell Biology"
                className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
              />
              {form.formState.errors.title ? (
                <span className="text-[12px] text-red-pen">
                  {form.formState.errors.title.message}
                </span>
              ) : null}
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-ink-muted">Subject</span>
              <input
                {...form.register("subject")}
                placeholder="e.g. Biology — Class XII"
                className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
              />
              {form.formState.errors.subject ? (
                <span className="text-[12px] text-red-pen">
                  {form.formState.errors.subject.message}
                </span>
              ) : null}
            </label>
          </section>

          {fields.map((field, index) => (
            <QuestionEditorCard
              key={field.id}
              index={index}
              form={form}
              canRemove={fields.length > 1}
              onRemove={() => remove(index)}
            />
          ))}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-4">
            <button
              type="button"
              onClick={() =>
                append({
                  number: fields.length + 1,
                  prompt: "",
                  topic: "",
                  max_marks: 5,
                  model_answer: "",
                  rubric: [
                    { id: newRubricId(), text: "", marks: 2.5 },
                    { id: newRubricId(), text: "", marks: 2.5 },
                  ],
                })
              }
              className="inline-flex h-9 items-center gap-2 rounded-sm border border-hairline bg-surface px-4 text-[13px] font-medium text-ink hover:border-ink"
            >
              <Plus size={14} /> Add question
            </button>

            <div className="flex items-center gap-4">
              <span className="font-mono text-[13px] text-ink-muted tabular-nums">
                Total: {totalExamMarks} marks
              </span>
              <button
                type="submit"
                disabled={!allRubricsBalanced || saving}
                title={
                  !allRubricsBalanced
                    ? "Assign rubric points matching max marks for every question to enable saving."
                    : undefined
                }
                className="h-9 rounded-sm bg-ink px-5 text-[13px] font-medium text-surface transition-colors hover:bg-red-pen disabled:cursor-not-allowed disabled:opacity-45"
              >
                {saving ? "Saving…" : "Save exam"}
              </button>
            </div>
          </div>
          {!allRubricsBalanced ? (
            <p className="text-right text-[12px] text-red-pen">
              Every question’s rubric points must sum exactly to its max marks before saving.
            </p>
          ) : null}
        </form>
      </main>
    </div>
  );
}
