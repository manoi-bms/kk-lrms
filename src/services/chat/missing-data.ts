// What a script sees where the system has no value.
//
// JavaScript treats null as 0: `null < 37` is true and `24 + null` is 24, so an
// unknown gestational age would count as preterm. Text cannot be mistaken for a
// number, and the caller also lists what was missing beside the script's result.
import type { JsonValue } from '@earendil-works/pi-ai';

type JsonSchema = Record<string, unknown>;

export const MISSING = 'ไม่มีข้อมูล';

/** Replaces every null, and says where they were ("hospitals[2].name"). */
export function markMissing(data: JsonValue): { data: JsonValue; missing: string[] } {
  const missing: string[] = [];
  const visit = (value: JsonValue, path: string): JsonValue => {
    if (value === null) {
      missing.push(path);
      return MISSING;
    }
    if (Array.isArray(value)) return value.map((item, i) => visit(item, `${path}[${i}]`));
    if (typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, visit(item, path ? `${path}.${key}` : key)]),
    );
  };
  return { data: visit(data, ''), missing };
}

/** The same change to the JSON Schema the data is described by. */
export function declareMissing(schema: JsonSchema): JsonSchema {
  const visit = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(visit);
    if (node === null || typeof node !== 'object') return node;
    const { type, ...rest } = Object.fromEntries(
      Object.entries(node).map(([key, item]) => [key, visit(item)]),
    );
    if (!Array.isArray(type) || !type.includes('null')) {
      return type === undefined ? rest : { ...rest, type };
    }
    const { description, ...shape } = rest;
    const known = type.filter((name) => name !== 'null').map((name) => ({ ...shape, type: name }));
    return {
      ...(description === undefined ? {} : { description }),
      anyOf: [...known, { type: 'string', enum: [MISSING] }],
    };
  };
  return visit(schema) as JsonSchema;
}
