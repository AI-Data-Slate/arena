import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import { readFileSync as syncRead } from 'node:fs';

export interface DemoManifest {
  title: string;
  slug: string;
  family: string;
  model: string;
  harness: string;
  route: string;
  date: string;
  prompt_ref: string;
  receipts: {
    wall_minutes: number;
    tokens_in: number;
    tokens_out: number;
    cost_usd: number;
    transcript_ref: string;
    nudges: string[];
  };
  scores: Record<string, number>;
  tags: string[];
}

export interface ValidationError {
  file: string;
  message: string;
}

const root = process.cwd();

export function createValidator(): ValidateFunction<DemoManifest> {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  const schema = JSON.parse(syncRead(path.join(root, 'schema/demo.schema.json'), 'utf8')) as object;
  return ajv.compile<DemoManifest>(schema);
}

export async function findDemoManifests(): Promise<string[]> {
  const demosDir = path.join(root, 'demos');
  let entries: string[];
  try {
    entries = await readdir(demosDir);
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of entries.sort()) {
    if (entry.startsWith('.')) continue;
    const manifest = path.join(demosDir, entry, 'demo.json');
    try {
      await readFile(manifest, 'utf8');
      found.push(manifest);
    } catch {
      // No manifest in this directory; skip.
    }
  }
  return found;
}

function formatErrors(errors: ErrorObject[] | null | undefined): string {
  return (errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message ?? 'invalid'}`).join('; ');
}

export async function validateAll(): Promise<ValidationError[]> {
  const validate = createValidator();
  const errors: ValidationError[] = [];
  for (const file of await findDemoManifests()) {
    let data: unknown;
    try {
      data = JSON.parse(await readFile(file, 'utf8')) as unknown;
    } catch (error) {
      errors.push({ file, message: `invalid JSON: ${(error as Error).message}` });
      continue;
    }
    if (!validate(data)) {
      errors.push({ file, message: formatErrors(validate.errors) });
    }
  }
  return errors;
}

export async function main(): Promise<void> {
  const errors = await validateAll();
  if (errors.length > 0) {
    for (const { file, message } of errors) {
      console.error(`${path.relative(root, file)}: ${message}`);
    }
    process.exitCode = 1;
  } else {
    console.log('All demo manifests valid.');
  }
}

const invoked = process.argv[1] ? import.meta.url.endsWith(path.basename(process.argv[1])) : false;
if (invoked) void main();
