export function isExpired(expiresAt, now = Date.now()) {
  return new Date(expiresAt).getTime() <= now;
}

export function calculateScore(totalMarks, passingMarks, correctAnswers, questionCount) {
  const totalCents = Math.round(Number(totalMarks) * 100);
  const passCents = Math.round(Number(passingMarks) * 100);
  const scoreCents = questionCount > 0 ? Math.round(totalCents * correctAnswers / questionCount) : 0;
  return { score: scoreCents / 100, passed: scoreCents >= passCents };
}
