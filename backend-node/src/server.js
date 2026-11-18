import { app } from './app.js';
import { pool } from './db.js';
import { finalizeExpiredBatch } from './exams.js';

const port = Number(process.env.PORT || 3000);
try {
  await pool.query('SELECT 1');
  app.listen(port, '0.0.0.0', () => console.log(`API listening on ${port}`));
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await finalizeExpiredBatch(); }
    catch (error) { console.error('Expiry check failed:', error.code || error.name); }
    finally { running = false; }
  };
  void tick();
  setInterval(tick, 15000).unref();
} catch (error) {
  console.error('Database connection failed:', error.code || error.name);
  process.exit(1);
}
