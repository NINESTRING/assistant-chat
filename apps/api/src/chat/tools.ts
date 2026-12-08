import { DiaryTools } from '../diary/diary.tools.js';
import { SchedulesTools } from '../schedules/schedules.tools.js';
import { SpendingTools } from '../spending/spending.tools.js';
import { WorkoutsTools } from '../workouts/workouts.tools.js';

/** Every agent function of the assistant: the 22 tools of assistant-mcp, by their provider classes. */
export const ALL_TOOLS = [SpendingTools, DiaryTools, WorkoutsTools, SchedulesTools];
