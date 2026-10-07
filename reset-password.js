'use strict';
// Reset any user's password from the command line (e.g. if the coordinator forgets theirs).
// Usage:  node reset-password.js someone@company.com NewPassword123
{ const [ma, mi] = process.versions.node.split('.').map(Number); if (ma < 22 || (ma === 22 && mi < 13)) { console.log(`DentFlow needs Node.js 22.13 or newer — you have ${process.versions.node}. Install the LTS from https://nodejs.org`); process.exit(1); } }
const path = require('path'); const crypto = require('crypto'); const { DatabaseSync } = require('node:sqlite');
const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 8) { console.log('Usage: node reset-password.js <email> <new password, 8+ characters>'); process.exit(1); }
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const db = new DatabaseSync(path.join(dataDir, 'dentflow.db'));
db.exec('PRAGMA busy_timeout = 5000;'); // DentFlow may be running and writing at the same moment
const u = db.prepare(`SELECT id, email, active FROM users WHERE lower(email)=lower(?)`).get(email);
if (!u) { console.log(`No user with the email ${email}. Check the spelling, or see Setup → People for the exact address.`); process.exit(1); }
const salt = crypto.randomBytes(16).toString('hex');
const hash = salt + ':' + crypto.scryptSync(password, salt, 64).toString('hex');
db.prepare(`UPDATE users SET password=?, must_change_password=1 WHERE id=?`).run(hash, u.id);
db.prepare(`DELETE FROM sessions WHERE user_id=?`).run(u.id);
console.log(`Password reset for ${u.email}. They will be asked to choose a new one at sign-in.`);
if (!u.active) console.log(`Note: this account is deactivated, so it still cannot sign in. The coordinator can reactivate it in Setup → People.`);
