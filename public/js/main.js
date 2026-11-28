/* DentFlow entry point (the one module index.html loads): core first, then every area module (each registers its
   pages, buttons and forms into core's registries), then boot(). */
import { boot } from './core.js';
import './shell.js';
import { startPolling } from './notifications.js';
import './overview.js';
import './dept.js';
import './projects.js';
import './stages.js'; // Set up stages on the Levels tab (Site 1.3 subset)
import './requests.js';
import './accounting.js';
import './finance.js';
import './finance-inventory.js';
import './marketing.js';
import './sales.js'; // 1.7: Sales' CRM (accounts, leads and the devices a lead registers)
import './tasks.js'; // 1.3: tasks & time, the content calendar and the expenses board
import './setup.js';
import './installation.js'; // Installation 1.6: the Jobs and Service calls tabs (UI.instTab)
import './inst-register.js'; // Installation 1.6: the Clinics & devices tab (UI.instRegister)
import './eng-devices.js'; // 1.7: the engineers' devices dashboard (UI.engTab)
import './inst-visit.js'; // Installation 1.6: the visit report screen (UI.instVisitReport)
import './upload.js';
import './access.js'; // sign-in loss: registers HOOKS.isCloudExpiry / handleExpiry / clearExpiry (not an area module)
import './background.js'; // C6: the warm light behind the signed-in app; registers HOOKS.bgMotion (not an area module)

await boot();
startPolling();
