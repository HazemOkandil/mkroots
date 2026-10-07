/* DentFlow entry point (the one module index.html loads): core first, then every area module (each registers its
   pages, buttons and forms into core's registries), then boot(). */
import { boot } from './core.js';
import './shell.js';
import { startPolling } from './notifications.js';
import './overview.js';
import './dept.js';
import './projects.js';
import './requests.js';
import './accounting.js';
import './finance.js';
import './marketing.js';
import './setup.js';
import './upload.js';

await boot();
startPolling();
