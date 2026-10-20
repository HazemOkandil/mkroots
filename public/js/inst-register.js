/* Installation 1.6: the Clinics & devices tab (inst_register; spec 5.10-5.15). installation.js hands it over (UI.instRegister); like the other
   Installation tabs it never loads the department workspace. Task 4 builds the frame; Tasks 6, 7, 8 and 15 fill it. */
import { UI, empty } from './core.js';
import { instPage } from './installation.js';

UI.instRegister = async (dep) => instPage(dep, 'inst_register',
  `<div class="panel">${empty('No clinics yet', 'Clinics, their devices, warranties and service dates will appear here.')}</div>`);
