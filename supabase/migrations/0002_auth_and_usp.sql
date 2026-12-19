-- Parakh migration 0002: University Faculty Auth (Supabase Auth) + Rubric Ripple Calibration USP

-- Faculty profile linked to Supabase Auth users
create table if not exists faculty_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'professor'
    check (role in ('professor', 'assistant_professor', 'lecturer', 'teaching_assistant', 'hod')),
  department text not null default 'Computer Science',
  institution text not null default 'GEC Gopalganj',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Link exams to their owning faculty member (nullable for migrated legacy rows)
alter table exams
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

create index if not exists idx_exams_owner_id on exams(owner_id);

-- Rubric Ripple calibration events (auditable USP log)
create table if not exists calibration_events (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  rubric_id text not null,
  source_answer_id uuid references answers(id) on delete set null,
  note text not null default '',
  previous_awarded numeric,
  new_awarded numeric not null,
  affected_answer_ids uuid[] not null default '{}',
  affected_count int not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_calibration_events_exam_id on calibration_events(exam_id);
create index if not exists idx_calibration_events_question_id on calibration_events(question_id);

-- Auto-create faculty profile on Supabase Auth signup (metadata from signUp)
create or replace function public.handle_new_faculty_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.faculty_profiles (id, email, full_name, role, department, institution)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'faculty'), '@', 1)),
    case
      when (new.raw_user_meta_data ->> 'role') in ('professor', 'assistant_professor', 'lecturer', 'teaching_assistant', 'hod')
      then new.raw_user_meta_data ->> 'role'
      else 'professor'
    end,
    coalesce(new.raw_user_meta_data ->> 'department', 'General Studies'),
    coalesce(new.raw_user_meta_data ->> 'institution', 'University')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_faculty on auth.users;
create trigger on_auth_user_created_faculty
  after insert on auth.users
  for each row execute procedure public.handle_new_faculty_user();

-- Row Level Security (data isolation between university faculty members)
alter table faculty_profiles enable row level security;
alter table exams enable row level security;
alter table questions enable row level security;
alter table students enable row level security;
alter table pages enable row level security;
alter table answers enable row level security;
alter table reports enable row level security;
alter table calibration_events enable row level security;

drop policy if exists "faculty_read_own_profile" on faculty_profiles;
create policy "faculty_read_own_profile" on faculty_profiles
  for select using (auth.uid() = id);

drop policy if exists "faculty_update_own_profile" on faculty_profiles;
create policy "faculty_update_own_profile" on faculty_profiles
  for update using (auth.uid() = id);

drop policy if exists "faculty_manage_own_exams" on exams;
create policy "faculty_manage_own_exams" on exams
  for all using (owner_id = auth.uid() or owner_id is null)
  with check (owner_id = auth.uid());

drop policy if exists "faculty_manage_own_questions" on questions;
create policy "faculty_manage_own_questions" on questions
  for all using (exists (select 1 from exams e where e.id = exam_id and (e.owner_id = auth.uid() or e.owner_id is null)));

drop policy if exists "faculty_manage_own_students" on students;
create policy "faculty_manage_own_students" on students
  for all using (exists (select 1 from exams e where e.id = exam_id and (e.owner_id = auth.uid() or e.owner_id is null)));

drop policy if exists "faculty_manage_own_pages" on pages;
create policy "faculty_manage_own_pages" on pages
  for all using (
    exists (
      select 1 from students s join exams e on e.id = s.exam_id
      where s.id = student_id and (e.owner_id = auth.uid() or e.owner_id is null)
    )
  );

drop policy if exists "faculty_manage_own_answers" on answers;
create policy "faculty_manage_own_answers" on answers
  for all using (
    exists (
      select 1 from students s join exams e on e.id = s.exam_id
      where s.id = student_id and (e.owner_id = auth.uid() or e.owner_id is null)
    )
  );

drop policy if exists "faculty_manage_own_reports" on reports;
create policy "faculty_manage_own_reports" on reports
  for all using (
    exists (
      select 1 from students s join exams e on e.id = s.exam_id
      where s.id = student_id and (e.owner_id = auth.uid() or e.owner_id is null)
    )
  );

drop policy if exists "faculty_manage_own_calibrations" on calibration_events;
create policy "faculty_manage_own_calibrations" on calibration_events
  for all using (
    exists (select 1 from exams e where e.id = exam_id and (e.owner_id = auth.uid() or e.owner_id is null))
  );
