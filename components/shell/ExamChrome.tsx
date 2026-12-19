"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ExamTabs, TopBar } from "@/components/shell/TopBar";
import type { ExamWithQuestions } from "@/lib/contracts";

export function ExamChrome({ children }: { children: React.ReactNode }) {
  const params = useParams<{ examId?: string }>();
  const examId = params?.examId;

  const { data } = useQuery<ExamWithQuestions>({
    queryKey: ["exam", examId],
    queryFn: async () => {
      const res = await fetch(`/api/exams/${examId}`);
      if (!res.ok) throw new Error("Could not load exam");
      return res.json();
    },
    enabled: Boolean(examId),
  });

  if (!examId) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-paper">
      <TopBar examTitle={data?.title} />
      <ExamTabs examId={examId} />
      {children}
    </div>
  );
}
