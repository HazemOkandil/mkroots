import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE l (d REAL, c REAL)');
const ins = db.prepare('INSERT INTO l VALUES (?,?)'); ins.run(Infinity, 0); ins.run(0, Infinity); ins.run(5, 0);
const r = db.prepare('SELECT SUM(d) d, SUM(c) c FROM l').get();
const money = (v) => Math.round((Number(v) || 0) * 100) / 100;
console.log(String(r.d), String(r.c), 'balance money(d-c)=', money(r.d - r.c), 'fmtMoney(null)=', (Number(null) || 0).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
