BEGIN;
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  name varchar(120) NOT NULL,
  email varchar(254) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role varchar(10) NOT NULL CHECK (role IN ('ADMIN','STUDENT')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS exams (
  id uuid PRIMARY KEY,
  title varchar(200) NOT NULL,
  description text NOT NULL DEFAULT '',
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 360),
  total_marks numeric(8,2) NOT NULL CHECK (total_marks > 0),
  passing_marks numeric(8,2) NOT NULL CHECK (passing_marks >= 0 AND passing_marks <= total_marks),
  starts_at timestamptz,
  ends_at timestamptz,
  status varchar(12) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED')),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_at IS NULL OR ends_at IS NULL OR starts_at < ends_at)
);
CREATE TABLE IF NOT EXISTS questions (
  id uuid PRIMARY KEY,
  prompt text NOT NULL CHECK (length(trim(prompt)) > 0),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS options (
  id uuid PRIMARY KEY,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(trim(label)) > 0),
  is_correct boolean NOT NULL DEFAULT false,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 10),
  UNIQUE(question_id, position),
  UNIQUE(id, question_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_correct_option ON options(question_id) WHERE is_correct;
CREATE TABLE IF NOT EXISTS exam_questions (
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  position integer NOT NULL,
  PRIMARY KEY(exam_id, question_id),
  UNIQUE(exam_id, position)
);
CREATE TABLE IF NOT EXISTS attempts (
  id uuid PRIMARY KEY,
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  status varchar(12) NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS','SUBMITTED')),
  submit_reason varchar(10) CHECK (submit_reason IN ('MANUAL','EXPIRED')),
  score numeric(8,2),
  total_marks numeric(8,2),
  passed boolean,
  UNIQUE(exam_id, student_id)
);
CREATE TABLE IF NOT EXISTS submitted_answers (
  attempt_id uuid NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  option_id uuid NOT NULL,
  PRIMARY KEY(attempt_id, question_id),
  FOREIGN KEY(option_id, question_id) REFERENCES options(id, question_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash char(64) PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exams_status_window_idx ON exams(status, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS questions_creator_idx ON questions(created_by);
CREATE INDEX IF NOT EXISTS attempts_student_idx ON attempts(student_id, started_at DESC);
CREATE INDEX IF NOT EXISTS attempts_exam_idx ON attempts(exam_id, status);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
COMMIT;
