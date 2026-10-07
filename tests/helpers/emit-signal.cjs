// Starts the real server in this process, then raises a signal on it after a delay. Used by the shutdown tests,
// because a signal cannot be sent portably to a child process on Windows. It is only ever started through the
// test helpers' env builder (a free port, 127.0.0.1, a temp DATA_DIR).
// Env: SIG (default SIGINT), DELAY in ms (default 1500). Everything else is the server's own configuration.
const path = require('path');
require(path.resolve('server.js'));
setTimeout(() => process.emit(process.env.SIG || 'SIGINT'), Number(process.env.DELAY || 1500));
