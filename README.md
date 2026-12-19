# Parakh

Grading handwritten answers is slow, and two teachers (or the same teacher at 9 AM and 9 PM) will not give the same marks for the same answer. Parakh takes a photo of a student's answer sheet, reads the handwriting, marks it against the teacher's own model answer, and shows its reasoning so the teacher can agree or change it in one click.

Built for the 24 Hours Hackathon at Government Engineering College, Gopalganj (PS 4: Handwritten Answer Evaluation).

<!-- TODO: add a screenshot of the review screen here -->

## The problem

A teacher with a class of 60 has to read 60 handwritten answers per question, keep the same standard from the first sheet to the last, spot students who copied each other, and then work out where the class is weak. That is hours of work, and the last part usually does not happen at all.

## What it does

- **Exam setup.** The teacher enters each question with a model answer and maximum marks.
- **Sheet upload.** Photos or PDFs of answer sheets, several students at once.
- **Reading and marking.** The handwriting is transcribed, then each answer is marked against the model answer. Every mark comes with the reasoning, the points the student missed, and a confidence score.
- **Teacher review.** The scan is on the left, the transcript and marks are on the right. The teacher can edit anything. Low-confidence answers are flagged so the teacher looks at those first.
- **Repeated answers.** Answers that are suspiciously similar across students are flagged.
- **Class analytics.** Average per question, score distribution, and the topics the class struggled with.
- **Student report.** A one-page report with strengths, gaps and feedback.

<!-- TODO: remove any item above that did not make it into the final build -->

## How it works

```
photo of answer sheet
        |
   upload to storage
        |
   vision model reads the handwriting  ->  transcript
        |
   marking against the teacher's model answer  ->  marks, reasoning, confidence
        |
   teacher review (edit / approve)
        |
   similarity check across students  +  class analytics  +  student report
```

<!-- TODO: replace with the real diagram once the architecture is settled -->

## Tech stack

- Next.js and TypeScript
- Supabase (Postgres and file storage)
- Gemini API for handwriting recognition and marking
- Embeddings and cosine similarity for repeated-answer detection
- Recharts for charts

<!-- TODO: correct this list to match what was actually built -->

## Running it locally

```bash
git clone https://github.com/IamAbhinavMind/problem.git
cd problem
npm install
cp .env.example .env.local     # then fill in your own keys
npm run dev
```

You need:

- a Gemini API key (from Google AI Studio)
- a Supabase project (URL and anon key)

<!-- TODO: add the exact env variable names and any seed command -->

## Limits I know about

- Handwriting recognition is not perfect. Messy writing, faint ink and smudged scans can produce wrong transcripts. That is why the teacher can always edit the transcript and the marks.
- The AI's marks are a first draft for the teacher, not a final result.
- Diagrams and very long answers are marked less reliably than short text answers.

<!-- TODO: edit this list after testing with real handwriting samples -->

## How it was built

I decided what the product should do, how marking should work, and what the teacher should see, and I reviewed the code. I used AI coding assistants (Google Antigravity) to write much of the code, and the product itself calls the Gemini API to read and mark answers. The hackathon rules allow this, and I am happy to walk through any part of the code.

## What I would do next

- Hindi and mixed Hindi-English handwriting
- Marking against a rubric with partial credit per point
- Support for diagrams and math
- Letting a teacher correct the AI once and have that correction apply to similar answers

## Team

<!-- TODO: names -->
