/**
 * Application logger.
 *  • development → colourised, human-readable console output
 *  • production  → structured JSON lines (ship to any log aggregator)
 * HTTP access logs come from morgan and are piped into this logger in prod.
 */
import winston from 'winston';
import { env } from '../config/env';

const devFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
    const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${timestamp} ${level}: ${stack ?? message}${extra}`;
  }),
);

const prodFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json(),
);

export const logger = winston.createLogger({
  level: env.isProd ? env.LOG_LEVEL : 'debug',
  format: env.isProd ? prodFormat : devFormat,
  defaultMeta: env.isProd ? { service: 'city-problem-reporter' } : undefined,
  transports: [new winston.transports.Console({ silent: env.isTest })],
});

/** Stream adapter so morgan can write access logs through winston. */
export const morganStream = {
  write: (message: string) => logger.http(message.trim()),
};
