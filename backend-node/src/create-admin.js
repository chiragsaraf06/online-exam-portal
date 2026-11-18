import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import bcrypt from 'bcrypt';
import { pool } from './db.js';

if (!process.stdin.isTTY) {
  console.error('Run this command in an interactive terminal.');
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const name = (await rl.question('Admin name: ')).trim();
const email = (await rl.question('Admin email: ')).trim().toLowerCase();
rl.close();
if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Enter a name and valid email.');
  process.exit(1);
}

function hiddenQuestion(label) {
  return new Promise((resolve, reject) => {
    let value = '';
    const onData = chunk => {
      for (const char of chunk.toString()) {
        if (char === '\r' || char === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.off('data', onData);
          process.stdin.pause();
          process.stdout.write('\n');
          resolve(value);
          return;
        } else if (char === '\u0003') {
          process.stdin.setRawMode(false);
          process.stdin.off('data', onData);
          process.stdin.pause();
          reject(new Error('Cancelled.'));
          return;
        } else if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
        } else if (char >= ' ') {
          value += char;
        }
      }
    };
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', onData);
    process.stdout.write(label);
  });
}

try {
  const password = await hiddenQuestion('Admin password (hidden): ');
  if (password.length < 12 || password.length > 128) throw new Error('Use a password of 12–128 characters.');
  const hash = await bcrypt.hash(password, 12);
  await pool.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)',
    [crypto.randomUUID(), name, email, hash, 'ADMIN']);
  console.log('Admin account created.');
} catch (error) {
  console.error(error.code === '23505' ? 'That email already exists.' : error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
