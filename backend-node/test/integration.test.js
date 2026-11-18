import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';
import { finalizeExpiredBatch } from '../src/exams.js';

const enabled = process.env.RUN_INTEGRATION === '1';
test('HTTP API, authorization, scoring, expiry and CRUD', { skip: !enabled }, async t => {
  const suffix = crypto.randomBytes(6).toString('hex');
  const password = `T3st-${suffix}-password!`;
  const hash = await bcrypt.hash(password, 4);
  const adminId = crypto.randomUUID();
  const client = await pool.connect();
  await client.query('BEGIN');
  const query = client.query.bind(client);
  const originalQuery = pool.query.bind(pool);
  const originalConnect = pool.connect.bind(pool);
  pool.query = (...args) => query(...args);
  pool.connect = async () => ({
    query: (sql, ...args) => ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql) ? Promise.resolve({ rows: [] }) : query(sql, ...args),
    release() {},
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => {
    try {
      pool.query = originalQuery;
      pool.connect = originalConnect;
      await query('ROLLBACK');
    } finally { client.release(); await new Promise(resolve => server.close(resolve)); await pool.end(); }
  });

  async function request(path, { cookie, method = 'GET', body, origin } = {}) {
    const response = await fetch(base + path, { method, headers: {
      ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(origin ? { Origin: origin } : {}),
    }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: response.status === 204 ? null : await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }

  await pool.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)',
    [adminId, 'Test Admin', `admin-${suffix}@example.test`, hash, 'ADMIN']);
  let response = await request('/auth/register', { method: 'POST', body: { name: 'Test Student', email: `student-${suffix}@example.test`, password } });
  assert.equal(response.status, 201);
  assert.equal(response.data.user.role, 'STUDENT');
  const studentCookie = response.cookie;
  response = await request('/auth/register', { method: 'POST', body: { name: 'Other Student', email: `other-${suffix}@example.test`, password } });
  assert.equal(response.status, 201);
  const otherCookie = response.cookie;
  response = await request('/auth/login', { method: 'POST', body: { email: `admin-${suffix}@example.test`, password } });
  assert.equal(response.status, 200);
  const adminCookie = response.cookie;
  assert.ok(adminCookie?.startsWith('portal_session='));
  assert.equal((await request('/admin/stats', { cookie: studentCookie })).status, 403);
  assert.equal((await request('/student/exams', { cookie: adminCookie })).status, 403);
  assert.equal((await request('/admin/stats', { cookie: adminCookie, origin: 'https://evil.example', method: 'POST' })).status, 403);

  response = await request('/admin/questions', { cookie: adminCookie, method: 'POST', body: { prompt: 'What is two plus two?', options: ['3', '4', '5'], correctOptionIndex: 1 } });
  assert.equal(response.status, 201); const questionId = response.data.id;
  response = await request('/admin/questions', { cookie: adminCookie });
  assert.equal(response.data.items.find(q => q.id === questionId).options.filter(o => o.isCorrect).length, 1);
  response = await request(`/admin/questions/${questionId}`, { cookie: adminCookie, method: 'PUT', body: { prompt: 'What is 2 + 2?', options: ['3', '4', '5'], correctOptionIndex: 1 } });
  assert.equal(response.status, 200);

  const examBody = { title: 'Test mathematics exam', description: 'Answer the question.', durationMinutes: 10, totalMarks: 10, passingMarks: 5, startsAt: null, endsAt: null };
  response = await request('/admin/exams', { cookie: adminCookie, method: 'POST', body: examBody });
  assert.equal(response.status, 201); const examId = response.data.id;
  assert.equal((await request(`/admin/exams/${examId}`, { cookie: adminCookie })).data.status, 'DRAFT');
  assert.equal((await request('/student/exams', { cookie: studentCookie })).data.items.some(e => e.id === examId), false);
  response = await request(`/admin/exams/${examId}/publish`, { cookie: adminCookie, method: 'POST' });
  assert.equal(response.status, 400);
  assert.match(response.data.error, /at least one question/i);
  response = await request(`/admin/exams/${examId}`, { cookie: adminCookie, method: 'PUT', body: { ...examBody, description: 'Updated instructions.' } });
  assert.equal(response.status, 200);
  response = await request(`/admin/exams/${examId}/questions`, { cookie: adminCookie, method: 'POST', body: { questionId } });
  assert.equal(response.status, 201);
  response = await request(`/admin/exams/${examId}/publish`, { cookie: adminCookie, method: 'POST' });
  assert.equal(response.status, 200);
  assert.equal((await request(`/admin/exams/${examId}`, { cookie: adminCookie })).data.status, 'PUBLISHED');
  assert.equal((await request(`/admin/questions/${questionId}`, { cookie: adminCookie, method: 'DELETE' })).status, 409);
  response = await request('/student/exams', { cookie: studentCookie });
  assert.equal(response.status, 200);
  assert.equal(response.data.items.some(e => e.id === examId), true);
  assert.equal(JSON.stringify(response.data).includes('isCorrect'), false);
  response = await request(`/student/exams/${examId}/start`, { cookie: studentCookie, method: 'POST' });
  assert.equal(response.status, 200); const attemptId = response.data.attemptId;
  assert.equal((await request('/admin/exams', { cookie: adminCookie })).data.items.find(e => e.id === examId).attempt_count, 1);
  response = await request(`/student/attempts/${attemptId}`, { cookie: studentCookie });
  assert.equal(response.status, 200);
  assert.equal(response.data.questions.length, 1);
  assert.equal(JSON.stringify(response.data).includes('isCorrect'), false);
  assert.equal(JSON.stringify(response.data).includes('is_correct'), false);
  assert.equal((await request(`/student/attempts/${attemptId}`, { cookie: otherCookie })).status, 404);
  const correctOptionId = (await pool.query('SELECT id FROM options WHERE question_id=$1 AND is_correct', [questionId])).rows[0].id;
  response = await request(`/student/attempts/${attemptId}/answers`, { cookie: studentCookie, method: 'PUT', body: { questionId, optionId: correctOptionId } });
  assert.equal(response.status, 200);
  response = await request(`/student/attempts/${attemptId}/submit`, { cookie: studentCookie, method: 'POST' });
  assert.equal(response.status, 200); assert.equal(Number(response.data.score), 10); assert.equal(response.data.passed, true);
  assert.equal((await request(`/student/attempts/${attemptId}/submit`, { cookie: studentCookie, method: 'POST' })).data.score, response.data.score);
  assert.equal((await request(`/student/attempts/${attemptId}/answers`, { cookie: studentCookie, method: 'PUT', body: { questionId, optionId: correctOptionId } })).status, 409);
  assert.equal((await request(`/student/results/${attemptId}`, { cookie: otherCookie })).status, 404);
  assert.equal((await request(`/student/results/${attemptId}`, { cookie: studentCookie })).status, 200);
  assert.equal((await request('/admin/attempts', { cookie: adminCookie })).data.items.some(a => a.id === attemptId), true);
  assert.equal((await request(`/admin/exams/${examId}/stats`, { cookie: adminCookie })).data.submissions, 1);
  assert.equal((await request(`/admin/exams/${examId}/unpublish`, { cookie: studentCookie, method: 'POST' })).status, 403);
  response = await request(`/admin/exams/${examId}/unpublish`, { cookie: adminCookie, method: 'POST' });
  assert.equal(response.status, 200);
  assert.equal(response.data.status, 'DRAFT');
  assert.equal((await request('/student/exams', { cookie: otherCookie })).data.items.some(e => e.id === examId), false);
  assert.equal((await request(`/student/exams/${examId}/start`, { cookie: otherCookie, method: 'POST' })).status, 404);
  assert.equal((await request(`/student/results/${attemptId}`, { cookie: studentCookie })).status, 200);
  assert.equal((await request(`/admin/questions/${questionId}`, { cookie: adminCookie, method: 'PUT', body: { prompt: 'What is 2 + 2?', options: ['3', '4', '5'], correctOptionIndex: 1 } })).status, 409);
  assert.equal((await request(`/admin/exams/${examId}/publish`, { cookie: adminCookie, method: 'POST' })).status, 200);
  assert.equal((await request('/student/exams', { cookie: otherCookie })).data.items.some(e => e.id === examId), true);

  response = await request('/admin/exams', { cookie: adminCookie, method: 'POST', body: { ...examBody, title: 'Expiry test exam' } });
  assert.equal(response.status, 201); const expExamId = response.data.id;
  assert.equal((await request(`/admin/exams/${expExamId}/questions`, { cookie: adminCookie, method: 'POST', body: { questionId } })).status, 201);
  assert.equal((await request(`/admin/exams/${expExamId}/publish`, { cookie: adminCookie, method: 'POST' })).status, 200);
  response = await request(`/student/exams/${expExamId}/start`, { cookie: studentCookie, method: 'POST' });
  assert.equal(response.status, 200); const expiredId = response.data.attemptId;
  await pool.query("UPDATE attempts SET expires_at=now()-interval '1 second' WHERE id=$1", [expiredId]);
  assert.ok((await finalizeExpiredBatch()) >= 1);
  response = await request(`/student/attempts/${expiredId}`, { cookie: studentCookie });
  assert.equal(response.data.attempt.status, 'SUBMITTED');
  assert.equal(response.data.attempt.submitReason, 'EXPIRED');
  assert.equal(Number(response.data.attempt.score), 0);

  response = await request('/admin/exams', { cookie: adminCookie, method: 'POST', body: {
    ...examBody, title: 'Upcoming exam', startsAt: new Date(Date.now() + 3600000).toISOString(),
    endsAt: new Date(Date.now() + 7200000).toISOString(),
  } });
  assert.equal(response.status, 201); const upcomingId = response.data.id;
  assert.equal((await request(`/admin/exams/${upcomingId}/questions`, { cookie: adminCookie, method: 'POST', body: { questionId } })).status, 201);
  assert.equal((await request(`/admin/exams/${upcomingId}/publish`, { cookie: adminCookie, method: 'POST' })).status, 200);
  assert.equal((await request(`/student/exams/${upcomingId}/start`, { cookie: studentCookie, method: 'POST' })).status, 403);

  // Deletion is scoped to one exam; all fixture changes are rolled back after the test.
  const adminExam = await request(`/admin/exams/${examId}`, { cookie: adminCookie });
  assert.equal(adminExam.data.attempt_count, 1);
  assert.equal((await request(`/admin/exams/${examId}`, { cookie: studentCookie, method: 'DELETE', body: { confirmTitle: examBody.title } })).status, 403);
  response = await request(`/admin/exams/${examId}`, { cookie: adminCookie, method: 'DELETE' });
  assert.equal(response.status, 400);
  assert.match(response.data.error, /exact title/i);
  assert.equal((await request(`/admin/exams/${examId}`, { cookie: adminCookie, method: 'DELETE', body: { confirmTitle: 'wrong title' } })).status, 400);
  assert.equal((await request(`/student/results/${attemptId}`, { cookie: studentCookie })).status, 200);
  response = await request(`/admin/exams/${examId}`, { cookie: adminCookie, method: 'DELETE', body: { confirmTitle: examBody.title } });
  assert.equal(response.status, 204);
  assert.equal((await request(`/admin/exams/${examId}`, { cookie: adminCookie })).status, 404);
  assert.equal((await request('/admin/exams', { cookie: adminCookie })).data.items.some(e => e.id === examId), false);
  assert.equal((await request(`/student/exams/${examId}`, { cookie: otherCookie })).status, 404);
  assert.equal((await request(`/student/results/${attemptId}`, { cookie: studentCookie })).status, 404);
  assert.equal((await request(`/student/attempts/${attemptId}`, { cookie: studentCookie })).status, 404);
  assert.equal((await request('/admin/attempts', { cookie: adminCookie })).data.items.some(a => a.id === attemptId), false);
  assert.equal((await request('/student/results', { cookie: studentCookie })).data.items.some(a => a.id === attemptId), false);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM submitted_answers WHERE attempt_id=$1', [attemptId])).rows[0].n, 0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM exam_questions WHERE exam_id=$1', [examId])).rows[0].n, 0);
  assert.equal((await pool.query('SELECT 1 FROM questions WHERE id=$1', [questionId])).rows.length, 1);
  assert.equal((await request(`/admin/exams/${expExamId}`, { cookie: adminCookie })).status, 200);
  assert.equal((await request(`/student/results/${expiredId}`, { cookie: studentCookie })).status, 200);
  assert.equal((await request(`/admin/exams/${upcomingId}`, { cookie: adminCookie })).status, 200);
  response = await request('/admin/exams', { cookie: adminCookie, method: 'POST', body: { ...examBody, title: 'Empty draft for deletion' } });
  assert.equal(response.status, 201);
  assert.equal((await request(`/admin/exams/${response.data.id}`, { cookie: adminCookie, method: 'DELETE' })).status, 204);

  assert.equal((await request('/auth/logout', { cookie: studentCookie, method: 'POST' })).status, 204);
  assert.equal((await request('/auth/me', { cookie: studentCookie })).status, 401);
  assert.equal((await request('/student/exams')).status, 401);
  assert.equal((await request('/auth/login', { method: 'POST', body: { email: `student-${suffix}@example.test`, password: 'wrong-password' } })).status, 401);
});
