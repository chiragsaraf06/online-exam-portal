import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { pool, transaction } from './db.js';
import { requireAuth, requireRole } from './auth.js';
import { HttpError, handler, pageQuery, sendPage, uuid, validate } from './http.js';
import { calculateScore, isExpired } from './scoring.js';

export const adminRouter = Router();
export const studentRouter = Router();
adminRouter.use(requireAuth, requireRole('ADMIN'));
studentRouter.use(requireAuth, requireRole('STUDENT'));

const dateField = z.coerce.date().nullable().optional();
const examSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).default(''),
  durationMinutes: z.coerce.number().int().min(1).max(360),
  totalMarks: z.coerce.number().positive().max(999999.99),
  passingMarks: z.coerce.number().min(0).max(999999.99),
  startsAt: dateField,
  endsAt: dateField,
}).refine(v => v.passingMarks <= v.totalMarks, { message: 'Passing marks cannot exceed total marks.' })
  .refine(v => !v.startsAt || !v.endsAt || v.startsAt < v.endsAt, { message: 'End must follow start.' });
const questionSchema = z.object({
  prompt: z.string().trim().min(5).max(5000),
  options: z.array(z.string().trim().min(1).max(1000)).min(2).max(10),
  correctOptionIndex: z.number().int().min(0).max(9),
}).refine(v => v.correctOptionIndex < v.options.length, { message: 'Choose a valid correct option.' });

async function editableExam(client, id) {
  const { rows } = await client.query(`SELECT e.*, EXISTS(SELECT 1 FROM attempts a WHERE a.exam_id=e.id) AS has_attempts
    FROM exams e WHERE e.id=$1 FOR UPDATE OF e`, [id]);
  if (!rows.length) throw new HttpError(404, 'Exam not found.');
  if (rows[0].has_attempts) throw new HttpError(409, 'This exam has attempts and cannot be changed.');
  return rows[0];
}

async function editableQuestion(client, id) {
  const { rows } = await client.query(`SELECT q.*, EXISTS(
    SELECT 1 FROM exam_questions eq JOIN exams e ON e.id=eq.exam_id
    WHERE eq.question_id=q.id AND (e.status='PUBLISHED' OR EXISTS(
      SELECT 1 FROM attempts a WHERE a.exam_id=e.id))) AS locked
    FROM questions q WHERE q.id=$1 FOR UPDATE OF q`, [id]);
  if (!rows.length) throw new HttpError(404, 'Question not found.');
  if (rows[0].locked) throw new HttpError(409, 'Question belongs to a published exam or an exam with attempts.');
  return rows[0];
}

adminRouter.get('/stats', handler(async (_req, res) => {
  const { rows } = await pool.query(`SELECT
    (SELECT count(*) FROM exams) AS exams,
    (SELECT count(*) FROM users WHERE role='STUDENT') AS students,
    (SELECT count(*) FROM attempts WHERE status='SUBMITTED') AS submissions,
    (SELECT round(avg(score),2) FROM attempts WHERE status='SUBMITTED') AS average_score`);
  res.json(rows[0]);
}));

adminRouter.get('/exams', handler(async (req, res) => {
  const { page, limit } = validate(pageQuery, req.query);
  const { rows } = await pool.query(`SELECT e.id,e.title,e.description,e.duration_minutes,e.total_marks,e.passing_marks,
    e.starts_at,e.ends_at,e.status,e.created_at,count(eq.question_id)::int AS question_count,
    (SELECT count(*)::int FROM attempts a WHERE a.exam_id=e.id) AS attempt_count
    FROM exams e LEFT JOIN exam_questions eq ON eq.exam_id=e.id
    GROUP BY e.id ORDER BY e.created_at DESC LIMIT $1 OFFSET $2`, [limit, (page - 1) * limit]);
  sendPage(res, rows, page, limit);
}));

adminRouter.get('/exams/:id', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const { rows } = await pool.query(`SELECT e.id,e.title,e.description,e.duration_minutes,e.total_marks,e.passing_marks,
    e.starts_at,e.ends_at,e.status,e.created_at,count(eq.question_id)::int AS question_count,
    (SELECT count(*)::int FROM attempts a WHERE a.exam_id=e.id) AS attempt_count
    FROM exams e LEFT JOIN exam_questions eq ON eq.exam_id=e.id WHERE e.id=$1 GROUP BY e.id`, [id]);
  if (!rows.length) throw new HttpError(404, 'Exam not found.');
  res.json(rows[0]);
}));

adminRouter.post('/exams', handler(async (req, res) => {
  const d = validate(examSchema, req.body);
  const id = crypto.randomUUID();
  await pool.query(`INSERT INTO exams(id,title,description,duration_minutes,total_marks,passing_marks,starts_at,ends_at,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
  [id, d.title, d.description, d.durationMinutes, d.totalMarks, d.passingMarks, d.startsAt || null, d.endsAt || null, req.user.id]);
  res.status(201).json({ id });
}));

adminRouter.put('/exams/:id', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const d = validate(examSchema, req.body);
  await transaction(async c => {
    await editableExam(c, id);
    await c.query(`UPDATE exams SET title=$2,description=$3,duration_minutes=$4,total_marks=$5,
      passing_marks=$6,starts_at=$7,ends_at=$8 WHERE id=$1`,
    [id, d.title, d.description, d.durationMinutes, d.totalMarks, d.passingMarks, d.startsAt || null, d.endsAt || null]);
  });
  res.json({ id });
}));

adminRouter.post('/exams/:id/publish', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  await transaction(async c => {
    const { rows: exams } = await c.query('SELECT * FROM exams WHERE id=$1 FOR UPDATE', [id]);
    if (!exams.length) throw new HttpError(404, 'Exam not found.');
    const exam = exams[0];
    if (!exam.title?.trim() || exam.duration_minutes < 1 || Number(exam.total_marks) <= 0 ||
      Number(exam.passing_marks) < 0 || Number(exam.passing_marks) > Number(exam.total_marks) ||
      (exam.starts_at && exam.ends_at && exam.starts_at >= exam.ends_at)) {
      throw new HttpError(400, 'Complete the exam title, duration, marks and schedule before publishing.');
    }
    const { rows } = await c.query(`SELECT eq.position, count(o.id)::int AS option_count,
      count(o.id) FILTER (WHERE o.is_correct)::int AS correct_count
      FROM exam_questions eq LEFT JOIN options o ON o.question_id=eq.question_id
      WHERE eq.exam_id=$1 GROUP BY eq.question_id,eq.position ORDER BY eq.position`, [id]);
    if (!rows.length) throw new HttpError(400, 'Add at least one question before publishing.');
    const invalid = rows.find(q => q.option_count < 2 || q.correct_count !== 1);
    if (invalid) throw new HttpError(400, `Question ${invalid.position} needs at least two options and exactly one correct answer.`);
    await c.query("UPDATE exams SET status='PUBLISHED' WHERE id=$1", [id]);
  });
  res.json({ id, status: 'PUBLISHED' });
}));

adminRouter.post('/exams/:id/unpublish', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const { rows } = await pool.query("UPDATE exams SET status='DRAFT' WHERE id=$1 AND status='PUBLISHED' RETURNING id", [id]);
  if (!rows.length) {
    const exists = await pool.query('SELECT 1 FROM exams WHERE id=$1', [id]);
    throw new HttpError(exists.rows.length ? 409 : 404, exists.rows.length ? 'Exam is already a draft.' : 'Exam not found.');
  }
  res.json({ id, status: 'DRAFT' });
}));

adminRouter.delete('/exams/:id', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  try {
    await transaction(async c => {
      const { rows } = await c.query('SELECT id,title FROM exams WHERE id=$1 FOR UPDATE', [id]);
      if (!rows.length) throw new HttpError(404, 'Exam not found. It may have already been deleted.');
      const count = await c.query('SELECT count(*)::int AS attempts FROM attempts WHERE exam_id=$1', [id]);
      if (count.rows[0].attempts > 0 && req.body?.confirmTitle !== rows[0].title) {
        throw new HttpError(400, 'This exam has student attempts. Type its exact title to confirm permanent deletion of attempts, answers and results.');
      }
      // Answers cascade from attempts; exam-question assignments cascade from exams.
      // Question Bank records and student accounts are never deleted here.
      await c.query('DELETE FROM attempts WHERE exam_id=$1', [id]);
      await c.query('DELETE FROM exams WHERE id=$1', [id]);
    });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.code === '23503') throw new HttpError(409, 'A related record still protects this exam. Nothing was deleted.');
    console.error('Exam deletion failed:', error.code || error.name || 'unknown');
    throw new HttpError(500, 'Exam deletion failed. No records were removed. Please try again.');
  }
  res.status(204).end();
}));

adminRouter.get('/exams/:id/questions', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const { rows } = await pool.query(`SELECT q.id,q.prompt,eq.position,
    coalesce(json_agg(json_build_object('id',o.id,'label',o.label,'isCorrect',o.is_correct,'position',o.position)
      ORDER BY o.position) FILTER (WHERE o.id IS NOT NULL),'[]') AS options
    FROM exam_questions eq JOIN questions q ON q.id=eq.question_id
    LEFT JOIN options o ON o.question_id=q.id WHERE eq.exam_id=$1
    GROUP BY q.id,eq.position ORDER BY eq.position`, [id]);
  res.json(rows);
}));

adminRouter.post('/exams/:id/questions', handler(async (req, res) => {
  const examId = validate(uuid, req.params.id);
  const questionId = validate(uuid, req.body?.questionId);
  await transaction(async c => {
    const exam = await editableExam(c, examId);
    if (exam.status !== 'DRAFT') throw new HttpError(409, 'Only draft exams can be edited.');
    const exists = await c.query('SELECT id FROM questions WHERE id=$1', [questionId]);
    if (!exists.rows.length) throw new HttpError(404, 'Question not found.');
    const pos = await c.query('SELECT coalesce(max(position),0)+1 AS next FROM exam_questions WHERE exam_id=$1', [examId]);
    try {
      await c.query('INSERT INTO exam_questions(exam_id,question_id,position) VALUES($1,$2,$3)',
        [examId, questionId, pos.rows[0].next]);
    } catch (error) {
      if (error.code === '23505') throw new HttpError(409, 'Question already assigned.');
      throw error;
    }
  });
  res.status(201).json({ examId, questionId });
}));

adminRouter.delete('/exams/:id/questions/:questionId', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const questionId = validate(uuid, req.params.questionId);
  await transaction(async c => {
    const exam = await editableExam(c, id);
    if (exam.status !== 'DRAFT') throw new HttpError(409, 'Only draft exams can be edited.');
    await c.query('DELETE FROM exam_questions WHERE exam_id=$1 AND question_id=$2', [id, questionId]);
  });
  res.status(204).end();
}));

adminRouter.get('/questions', handler(async (req, res) => {
  const { page, limit } = validate(pageQuery, req.query);
  const { rows } = await pool.query(`SELECT q.id,q.prompt,q.created_at,
    coalesce(json_agg(json_build_object('id',o.id,'label',o.label,'isCorrect',o.is_correct,'position',o.position)
      ORDER BY o.position) FILTER (WHERE o.id IS NOT NULL),'[]') AS options
    FROM questions q LEFT JOIN options o ON o.question_id=q.id
    GROUP BY q.id ORDER BY q.created_at DESC LIMIT $1 OFFSET $2`, [limit, (page - 1) * limit]);
  sendPage(res, rows, page, limit);
}));

async function insertOptions(c, questionId, d) {
  for (let i = 0; i < d.options.length; i++) {
    await c.query('INSERT INTO options(id,question_id,label,is_correct,position) VALUES($1,$2,$3,$4,$5)',
      [crypto.randomUUID(), questionId, d.options[i], i === d.correctOptionIndex, i + 1]);
  }
}

adminRouter.post('/questions', handler(async (req, res) => {
  const d = validate(questionSchema, req.body);
  const id = crypto.randomUUID();
  await transaction(async c => {
    await c.query('INSERT INTO questions(id,prompt,created_by) VALUES($1,$2,$3)', [id, d.prompt, req.user.id]);
    await insertOptions(c, id, d);
  });
  res.status(201).json({ id });
}));

adminRouter.put('/questions/:id', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const d = validate(questionSchema, req.body);
  await transaction(async c => {
    await editableQuestion(c, id);
    await c.query('UPDATE questions SET prompt=$2 WHERE id=$1', [id, d.prompt]);
    await c.query('DELETE FROM options WHERE question_id=$1', [id]);
    await insertOptions(c, id, d);
  });
  res.json({ id });
}));

adminRouter.delete('/questions/:id', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  await transaction(async c => {
    await editableQuestion(c, id);
    const linked = await c.query('SELECT 1 FROM exam_questions WHERE question_id=$1 LIMIT 1', [id]);
    if (linked.rows.length) throw new HttpError(409, 'Remove this question from draft exams first.');
    await c.query('DELETE FROM questions WHERE id=$1', [id]);
  });
  res.status(204).end();
}));

adminRouter.get('/attempts', handler(async (req, res) => {
  const { page, limit } = validate(pageQuery, req.query);
  const { rows } = await pool.query(`SELECT a.id,a.exam_id,e.title AS exam_title,u.name AS student_name,
    u.email AS student_email,a.status,a.score,a.total_marks,a.passed,a.started_at,a.submitted_at
    FROM attempts a JOIN exams e ON e.id=a.exam_id JOIN users u ON u.id=a.student_id
    ORDER BY a.started_at DESC LIMIT $1 OFFSET $2`, [limit, (page - 1) * limit]);
  sendPage(res, rows, page, limit);
}));

adminRouter.get('/exams/:id/stats', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const { rows } = await pool.query(`SELECT e.id,e.title,count(a.id)::int AS attempts,
    count(a.id) FILTER (WHERE a.status='SUBMITTED')::int AS submissions,
    count(a.id) FILTER (WHERE a.passed)::int AS passed,
    round(avg(a.score),2) AS average_score
    FROM exams e LEFT JOIN attempts a ON a.exam_id=e.id WHERE e.id=$1 GROUP BY e.id`, [id]);
  if (!rows.length) throw new HttpError(404, 'Exam not found.');
  res.json(rows[0]);
}));

function resultView(attempt) {
  return { id: attempt.id, examId: attempt.exam_id, examTitle: attempt.exam_title,
    score: attempt.score, totalMarks: attempt.total_marks, passed: attempt.passed,
    status: attempt.status, submittedAt: attempt.submitted_at, submitReason: attempt.submit_reason };
}

async function finishLocked(c, attempt, manual) {
  if (attempt.status === 'SUBMITTED') return attempt;
  const expired = isExpired(attempt.expires_at);
  if (!manual && !expired) return attempt;
  const { rows } = await c.query(`SELECT count(*)::int AS total,
    count(*) FILTER (WHERE o.is_correct)::int AS correct
    FROM exam_questions eq LEFT JOIN submitted_answers sa
      ON sa.question_id=eq.question_id AND sa.attempt_id=$1
    LEFT JOIN options o ON o.id=sa.option_id
    WHERE eq.exam_id=$2`, [attempt.id, attempt.exam_id]);
  const { score, passed } = calculateScore(attempt.exam_total_marks, attempt.passing_marks, rows[0].correct, rows[0].total);
  const { rows: updated } = await c.query(`UPDATE attempts SET status='SUBMITTED',submitted_at=now(),
    submit_reason=$2,score=$3,total_marks=$4,passed=$5 WHERE id=$1 RETURNING *`,
  [attempt.id, expired ? 'EXPIRED' : 'MANUAL', score, attempt.exam_total_marks, passed]);
  return { ...updated[0], exam_title: attempt.exam_title };
}

export async function finalizeExpiredBatch() {
  return transaction(async c => {
    const { rows } = await c.query(`SELECT a.*,e.title AS exam_title,e.total_marks AS exam_total_marks,e.passing_marks
      FROM attempts a JOIN exams e ON e.id=a.exam_id
      WHERE a.status='IN_PROGRESS' AND a.expires_at<=now()
      ORDER BY a.expires_at LIMIT 50 FOR UPDATE OF a SKIP LOCKED`);
    for (const attempt of rows) await finishLocked(c, attempt, false);
    return rows.length;
  });
}

async function withAttempt(id, studentId, work) {
  return transaction(async c => {
    const { rows } = await c.query(`SELECT a.*,e.title AS exam_title,e.total_marks AS exam_total_marks,e.passing_marks
      FROM attempts a JOIN exams e ON e.id=a.exam_id
      WHERE a.id=$1 AND a.student_id=$2 FOR UPDATE OF a`, [id, studentId]);
    if (!rows.length) throw new HttpError(404, 'Attempt not found.');
    return work(c, rows[0]);
  });
}

studentRouter.get('/exams', handler(async (req, res) => {
  const { page, limit } = validate(pageQuery, req.query);
  const { rows } = await pool.query(`SELECT e.id,e.title,e.description,e.duration_minutes,e.total_marks,e.passing_marks,
    e.starts_at,e.ends_at,a.id AS attempt_id,a.status AS attempt_status,
    count(eq.question_id)::int AS question_count
    FROM exams e LEFT JOIN attempts a ON a.exam_id=e.id AND a.student_id=$1
    LEFT JOIN exam_questions eq ON eq.exam_id=e.id
    WHERE e.status='PUBLISHED' AND (e.ends_at IS NULL OR e.ends_at>now())
    GROUP BY e.id,a.id ORDER BY e.starts_at NULLS FIRST,e.created_at DESC LIMIT $2 OFFSET $3`,
  [req.user.id, limit, (page - 1) * limit]);
  sendPage(res, rows, page, limit);
}));

studentRouter.get('/exams/:id', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const { rows } = await pool.query(`SELECT e.id,e.title,e.description,e.duration_minutes,e.total_marks,e.passing_marks,
    e.starts_at,e.ends_at,count(eq.question_id)::int AS question_count,
    a.id AS attempt_id,a.status AS attempt_status
    FROM exams e LEFT JOIN exam_questions eq ON eq.exam_id=e.id
    LEFT JOIN attempts a ON a.exam_id=e.id AND a.student_id=$2
    WHERE e.id=$1 AND e.status='PUBLISHED' GROUP BY e.id,a.id`, [id, req.user.id]);
  if (!rows.length) throw new HttpError(404, 'Exam not found.');
  res.json(rows[0]);
}));

studentRouter.post('/exams/:id/start', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const attempt = await transaction(async c => {
    const { rows } = await c.query('SELECT e.*,now() AS server_now FROM exams e WHERE e.id=$1 FOR SHARE OF e', [id]);
    if (!rows.length || rows[0].status !== 'PUBLISHED') throw new HttpError(404, 'Exam not found.');
    const exam = rows[0];
    const now = new Date(exam.server_now).getTime();
    if (exam.starts_at && new Date(exam.starts_at).getTime() > now) throw new HttpError(403, 'Exam has not started yet.');
    if (exam.ends_at && new Date(exam.ends_at).getTime() <= now) throw new HttpError(403, 'Exam has ended.');
    const count = await c.query('SELECT 1 FROM exam_questions WHERE exam_id=$1 LIMIT 1', [id]);
    if (!count.rows.length) throw new HttpError(409, 'Exam has no questions.');
    const expires = new Date(Math.min(now + exam.duration_minutes * 60000,
      exam.ends_at ? new Date(exam.ends_at).getTime() : Infinity));
    const { rows: inserted } = await c.query(`INSERT INTO attempts(id,exam_id,student_id,expires_at)
      VALUES($1,$2,$3,$4) ON CONFLICT(exam_id,student_id) DO UPDATE SET id=attempts.id
      RETURNING id,status`, [crypto.randomUUID(), id, req.user.id, expires]);
    return inserted[0];
  });
  res.status(attempt.status === 'SUBMITTED' ? 409 : 200).json(attempt.status === 'SUBMITTED'
    ? { error: 'This exam was already submitted.', attemptId: attempt.id }
    : { attemptId: attempt.id });
}));

studentRouter.get('/attempts/:id', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const attempt = await withAttempt(id, req.user.id, (c, a) => finishLocked(c, a, false));
  if (attempt.status === 'SUBMITTED') return res.json({ attempt: resultView(attempt), questions: [] });
  const { rows } = await pool.query(`SELECT q.id,q.prompt,eq.position,sa.option_id AS selected_option_id,
    json_agg(json_build_object('id',o.id,'label',o.label) ORDER BY o.position) AS options
    FROM exam_questions eq JOIN questions q ON q.id=eq.question_id
    JOIN options o ON o.question_id=q.id
    LEFT JOIN submitted_answers sa ON sa.attempt_id=$1 AND sa.question_id=q.id
    WHERE eq.exam_id=$2 GROUP BY q.id,eq.position,sa.option_id ORDER BY eq.position`, [id, attempt.exam_id]);
  res.json({ attempt: { id, examId: attempt.exam_id, examTitle: attempt.exam_title,
    expiresAt: attempt.expires_at, status: attempt.status }, questions: rows });
}));

studentRouter.put('/attempts/:id/answers', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const questionId = validate(uuid, req.body?.questionId);
  const optionId = validate(uuid, req.body?.optionId);
  const response = await withAttempt(id, req.user.id, async (c, a) => {
    if (a.status === 'SUBMITTED') throw new HttpError(409, 'Attempt already submitted.');
    if (isExpired(a.expires_at)) {
      const finished = await finishLocked(c, a, false);
      return { expired: true, result: resultView(finished) };
    }
    const valid = await c.query(`SELECT 1 FROM exam_questions eq JOIN options o
      ON o.question_id=eq.question_id WHERE eq.exam_id=$1 AND eq.question_id=$2 AND o.id=$3`,
    [a.exam_id, questionId, optionId]);
    if (!valid.rows.length) throw new HttpError(400, 'Option does not belong to this exam question.');
    await c.query(`INSERT INTO submitted_answers(attempt_id,question_id,option_id) VALUES($1,$2,$3)
      ON CONFLICT(attempt_id,question_id) DO UPDATE SET option_id=excluded.option_id`, [id, questionId, optionId]);
    return { saved: true };
  });
  res.status(response.expired ? 409 : 200).json(response);
}));

studentRouter.post('/attempts/:id/submit', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const result = await withAttempt(id, req.user.id, (c, a) => finishLocked(c, a, true));
  res.json(resultView(result));
}));

studentRouter.get('/results', handler(async (req, res) => {
  const { page, limit } = validate(pageQuery, req.query);
  const { rows } = await pool.query(`SELECT a.id,a.exam_id,e.title AS exam_title,a.status,a.score,a.total_marks,
    a.passed,a.started_at,a.expires_at,a.submitted_at,a.submit_reason
    FROM attempts a JOIN exams e ON e.id=a.exam_id
    WHERE a.student_id=$1 ORDER BY a.started_at DESC LIMIT $2 OFFSET $3`,
  [req.user.id, limit, (page - 1) * limit]);
  sendPage(res, rows, page, limit);
}));

studentRouter.get('/results/:id', handler(async (req, res) => {
  const id = validate(uuid, req.params.id);
  const result = await withAttempt(id, req.user.id, (c, a) => finishLocked(c, a, false));
  res.json(resultView(result));
}));
