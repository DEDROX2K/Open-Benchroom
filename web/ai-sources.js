// Where the chat's lookups read from: the user's Drive files and calendar (web/ai-tools.js does the looking).
import * as drive from './drive.js';
import { loadCalendar } from './calendar-store.js';
import { createToolbox } from './ai-tools.js';

let box = null;
export const toolbox = () => (box ||= createToolbox({ listFiles: drive.listFiles, readJson: drive.readFile, readText: drive.readText, events: loadCalendar }));
