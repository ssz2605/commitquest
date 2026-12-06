// @ts-check
/**
 * Command registry (TWO_PERSON_WORK_SPLIT.md §6: one command per file).
 * Order here is the order shown in `--help`.
 */
import * as dashboard from './dashboard.js';
import * as init from './init.js';
import * as sync from './sync.js';
import * as profile from './profile.js';
import * as stats from './stats.js';
import * as status from './status.js';
import * as quests from './quests.js';
import * as inventory from './inventory.js';
import * as achievements from './achievements.js';
import * as battles from './battles.js';
import * as auth from './auth.js';
import * as config from './config.js';
import * as doctor from './doctor.js';
import * as exportCmd from './export.js';

/** @type {import('./types.js').RegisterCommand[]} */
export const COMMANDS = [
  dashboard.register,
  init.register,
  sync.register,
  profile.register,
  stats.register,
  status.register,
  quests.register,
  inventory.register,
  achievements.register,
  battles.register,
  auth.register,
  config.register,
  doctor.register,
  exportCmd.register,
];

export { dashboardHandler } from './dashboard.js';
