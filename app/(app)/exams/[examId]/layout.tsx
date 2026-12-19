import { ExamChrome } from "@/components/shell/ExamChrome";

export default function ExamSubLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ExamChrome>{children}</ExamChrome>;
}
