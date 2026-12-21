import { AXES } from './types';

const side = { enum: ['A', 'B', 'tie'] };
const codename = { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' };

const common = {
  pair: { type: 'string', pattern: '^[a-z0-9-]+__[a-z0-9-]+$' },
  order: { type: 'array', items: codename, minItems: 2, maxItems: 2 },
  overall: side,
  axes: {
    type: 'object',
    properties: Object.fromEntries(AXES.map((a) => [a, side])),
    required: [...AXES],
    additionalProperties: false,
  },
};

export const verdictSchema = {
  $id: 'verdict',
  type: 'object',
  properties: {
    ...common,
    judge: { type: 'string', minLength: 1 },
    seat: { type: 'integer', minimum: 1 },
    reason: { type: 'string' },
  },
  required: ['pair', 'judge', 'order', 'overall', 'axes', 'reason'],
  additionalProperties: false,
};

export const ballotSchema = {
  $id: 'ballot',
  type: 'object',
  properties: {
    ...common,
    voter: { type: 'string', minLength: 1 },
    reason: { type: 'string' },
  },
  required: ['pair', 'voter', 'order', 'overall', 'axes'],
  additionalProperties: false,
};

export const familiesSchema = {
  $id: 'families',
  type: 'object',
  properties: {
    judges: { type: 'object', additionalProperties: { type: 'string' } },
    entries: { type: 'object', additionalProperties: { type: 'string' } },
  },
  additionalProperties: false,
};
