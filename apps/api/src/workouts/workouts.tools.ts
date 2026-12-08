import { Injectable } from '@nestjs/common';
import { AgentFunction, type AgentFunctionContext } from '@nestjs/ai';
import { CurrentUser } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import { z } from 'zod';
import { parseDuration } from './duration.js';
import { WORKOUT_KINDS, WorkoutsService, type NewWorkout } from './workouts.service.js';

export const day = z.iso.date().describe('A calendar day as YYYY-MM-DD, such as 2026-11-03');
const kind = z.enum(WORKOUT_KINDS).describe('running for a run, yoga for a yoga class attended');
const distanceKm = z
  .number()
  .positive()
  .max(1000)
  .describe('The distance in km, such as 10 or 5.2');
const duration = z
  .string()
  .refine((text) => parseDuration(text) !== null, { message: 'Write the duration as MM:SS or H:MM:SS' })
  .describe('How long it took, as MM:SS or H:MM:SS: "52:30" for 52분 30초, "1:05:00" for 1시간 5분, "60:00" for 60분');
const memo = z.string().trim().min(1).max(200).describe('Anything else worth keeping, such as the place or the class');

const logWorkoutSchema = z
  .object({
    date: day.describe("The day of the workout. Work out 오늘, 어제 and the like from today's date"),
    kind,
    distanceKm: distanceKm.optional().describe('The distance in km, such as 10 or 5.2. Required for running'),
    duration: duration.optional().describe('How long it took, as MM:SS or H:MM:SS. Required for running, optional for yoga'),
    memo: memo.optional(),
  })
  .refine(({ kind, distanceKm, duration }) => kind !== 'running' || (distanceKm !== undefined && duration !== undefined), {
    message: 'A run needs distanceKm and duration',
  })
  .refine(({ kind, distanceKm }) => kind !== 'yoga' || distanceKm === undefined, { message: 'Yoga has no distance' });

const range = {
  from: day.optional().describe('The first day to include, as YYYY-MM-DD'),
  to: day.optional().describe('The last day to include, as YYYY-MM-DD'),
};

export const listWorkoutsSchema = z.object({
  ...range,
  kind: kind.optional().describe('Only workouts of this kind'),
  limit: z.number().int().min(1).max(200).default(50).describe('How many workouts to return, newest first'),
});

export const summarizeWorkoutsSchema = z.object(range);

// The id column's integer range.
const workoutId = z.number().int().min(1).max(2_147_483_647).describe('The id list-workouts returned for the workout');

const updateWorkoutSchema = z
  .object({
    id: workoutId,
    date: day.optional(),
    distanceKm: distanceKm.optional(),
    duration: duration.nullable().optional().describe('How long it took, as MM:SS or H:MM:SS, or null to clear it (yoga only)'),
    memo: memo.nullable().optional().describe('The memo, or null to clear it'),
  })
  .refine(({ id: _id, ...changes }) => Object.values(changes).some((value) => value !== undefined), {
    message: 'Pass at least one field to change besides id',
  });

const deleteWorkoutSchema = z.object({ id: workoutId });


const toMeters = (km: number) => Math.round(km * 1000);
const toSeconds = (text: string) => parseDuration(text)!;

// Global guards run on agent function calls too, and the throttler's would count every tool call of every
// user as one client: the chat route is limited per user instead.
@SkipThrottle({ default: true, chat: true })
@Injectable()
export class WorkoutsTools {
  constructor(private readonly workouts: WorkoutsService) {}

  @AgentFunction({
    name: 'log-workout',
    description:
      'Store a workout when the user tells you about one: a run with its distance and duration, or a yoga class they went to. Logging the same run (same day, distance and duration) or yoga on the same day again stores nothing and returns the stored one with duplicate: true. Returns the workout with its duration and pace written out',
    inputSchema: logWorkoutSchema,
  })
  log(
    { date, kind, distanceKm, duration, memo }: z.infer<typeof logWorkoutSchema>,
    _ctx: AgentFunctionContext,
    @CurrentUser('id') ownerId: string,
  ) {
    const workout: NewWorkout =
      kind === 'running'
        ? { kind, date, distanceM: toMeters(distanceKm!), durationS: toSeconds(duration!), memo }
        : { kind, date, durationS: duration === undefined ? undefined : toSeconds(duration), memo };
    return this.workouts.log(ownerId, workout);
  }

  @AgentFunction({
    name: 'list-workouts',
    description: 'List workouts by day range and kind, newest first. For counts and totals use summarize-workouts instead of adding these up',
    inputSchema: listWorkoutsSchema,
  })
  async list(input: z.infer<typeof listWorkoutsSchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return { workouts: await this.workouts.list(ownerId, input) };
  }

  @AgentFunction({
    name: 'summarize-workouts',
    description:
      'Workout statistics for a day range (leave both out for all time): how many times each kind was done and when last, the runs added up (count, distance in meters, time, average pace, the longest and the fastest), and the count of each kind by month. Report these numbers rather than computing your own',
    inputSchema: summarizeWorkoutsSchema,
  })
  summarize(input: z.infer<typeof summarizeWorkoutsSchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return this.workouts.summarize(ownerId, input);
  }

  @AgentFunction({
    name: 'personal-records',
    description:
      'The fastest run at 5K, 10K, half (하프) and full (풀) marathon distance. A run counts for a distance when it is that distance or up to 3% longer; record is null when there is none',
    inputSchema: z.object({}),
  })
  async personalRecords(_input: object, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return { records: await this.workouts.personalRecords(ownerId) };
  }

  @AgentFunction({
    name: 'update-workout',
    description:
      'Correct one workout: pass its id from list-workouts and only the fields to change. Its kind cannot change: delete it and log it again. Returns the workout as it is now',
    inputSchema: updateWorkoutSchema,
  })
  update(
    { id, date, distanceKm, duration, memo }: z.infer<typeof updateWorkoutSchema>,
    _ctx: AgentFunctionContext,
    @CurrentUser('id') ownerId: string,
  ) {
    return this.workouts.update(ownerId, id, {
      date,
      distanceM: distanceKm === undefined ? undefined : toMeters(distanceKm),
      durationS: duration === undefined || duration === null ? duration : toSeconds(duration),
      memo,
    });
  }

  @AgentFunction({
    name: 'delete-workout',
    description: 'Delete one workout: pass its id from list-workouts. Returns the deleted workout',
    inputSchema: deleteWorkoutSchema,
  })
  delete({ id }: z.infer<typeof deleteWorkoutSchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return this.workouts.delete(ownerId, id);
  }
}
