-- Parakh database schema (PRD §5.1)
create extension if not exists "pgcrypto";

create table if not exists exams (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null,
  created_at timestamptz not null default now()
);

create table if not exists questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  number int not null,
  prompt text not null,
  topic text not null,
  max_marks numeric not null,
  model_answer text not null,
  rubric jsonb not null,
  unique (exam_id, number)
);

create table if not exists students (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  name text not null,
  roll_no text not null,
  status text not null default 'draft'
    check (status in ('draft', 'uploaded', 'queued', 'transcribing', 'grading', 'ready', 'failed')),
  error text,
  processed_at timestamptz
);

create table if not exists pages (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  page_no int not null,
  storage_path text not null,
  width int not null,
  height int not null,
  unique (student_id, page_no)
);

create table if not exists answers (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  attempted boolean not null default false,
  transcript text not null default '',
  legibility real,
  page_refs int[] not null default '{}',
  transcript_edited boolean not null default false,
  grade jsonb,
  confidence real,
  marks_ai numeric,
  marks_final numeric,
  overridden boolean not null default false,
  flags text[] not null default '{}',
  review_status text not null default 'pending'
    check (review_status in ('pending', 'approved')),
  embedding float8[],
  unique (student_id, question_id)
);

create table if not exists reports (
  student_id uuid primary key references students(id) on delete cascade,
  content jsonb not null,
  marks_hash text not null,
  generated_at timestamptz not null default now()
);

create table if not exists ai_runs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references students(id) on delete set null,
  answer_id uuid references answers(id) on delete set null,
  pass text not null check (pass in ('transcribe', 'grade', 'embed', 'report', 'rubric')),
  model text not null,
  prompt_version text not null,
  latency_ms int not null,
  input_tokens int,
  output_tokens int,
  ok boolean not null,
  error text,
  raw jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_questions_exam_id on questions(exam_id);
create index if not exists idx_students_exam_id on students(exam_id);
create index if not exists idx_pages_student_id on pages(student_id);
create index if not exists idx_answers_student_id on answers(student_id);
create index if not exists idx_answers_question_id on answers(question_id);
create index if not exists idx_ai_runs_student_id on ai_runs(student_id);

-- Private storage bucket for answer-sheet scans (PRD §5.2)
insert into storage.buckets (id, name, public)
values ('scans', 'scans', false)
on conflict (id) do nothing;
