import type { FastifyInstance } from 'fastify';
import {
  CalendarResponseSchema,
  ConstructorStandingsResponseSchema,
  DriverStandingsResponseSchema,
  ResultsResponseSchema,
  SeasonResultsResponseSchema,
  SeasonStatsResponseSchema,
} from '../../../shared/src/schemas';
import type { SeasonService } from '../services/season';
import type { AppConfig } from '../config';
import { roundFrom, sendContract, yearFrom } from './helpers';

export function registerSeasonRoutes(
  app: FastifyInstance,
  deps: { season: SeasonService; config: AppConfig }
): void {
  const { season, config } = deps;

  const resolveYear = (request: Parameters<typeof yearFrom>[0]): number => {
    try {
      return yearFrom(request);
    } catch {
      return config.SEASON;
    }
  };

  app.get('/api/season/:year/calendar', async (request, reply) => {
    const year = resolveYear(request);
    const { value, meta } = await season.calendar(year);
    return sendContract(reply, CalendarResponseSchema, { season: year, rounds: value, meta }, meta);
  });

  app.get('/api/season/:year/results', async (request, reply) => {
    const year = resolveYear(request);
    const { value, meta } = await season.seasonResults(year);
    return sendContract(reply, SeasonResultsResponseSchema, { season: year, rounds: value, meta }, meta);
  });

  app.get('/api/season/:year/round/:round/results', async (request, reply) => {
    const year = resolveYear(request);
    const round = roundFrom(request);
    const { value, meta } = await season.results(year, round);
    return sendContract(
      reply,
      ResultsResponseSchema,
      { season: year, race: value.race, results: value.results, meta },
      meta
    );
  });

  app.get('/api/season/:year/standings/drivers', async (request, reply) => {
    const year = resolveYear(request);
    const { value, meta } = await season.driverStandings(year);
    return sendContract(reply, DriverStandingsResponseSchema, { ...value, meta }, meta);
  });

  app.get('/api/season/:year/standings/constructors', async (request, reply) => {
    const year = resolveYear(request);
    const { value, meta } = await season.constructorStandings(year);
    return sendContract(reply, ConstructorStandingsResponseSchema, { ...value, meta }, meta);
  });

  app.get('/api/season/:year/stats', async (request, reply) => {
    const year = resolveYear(request);
    const { value, meta } = await season.stats(year);
    return sendContract(reply, SeasonStatsResponseSchema, { stats: value, meta }, meta);
  });
}
