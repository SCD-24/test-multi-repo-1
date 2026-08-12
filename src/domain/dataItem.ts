/**
 * Shared envelope and type discriminator for every item this service emits.
 *
 * Both telemetry readings and generic objects extend Envelope, so any SSE
 * subscriber can decode the common fields before branching on `type`.
 */

/** The two kinds of data this generator can produce. */
export const GENERATOR_TYPES = ['telemetry', 'object'] as const;

/** Union of all recognised generator type strings. */
export type GeneratorType = (typeof GENERATOR_TYPES)[number];

/**
 * Returns true when `value` is a recognised GeneratorType string.
 *
 * Use this to validate user-supplied input (e.g. the ?type query parameter)
 * before narrowing to GeneratorType.
 */
export function isGeneratorType(value: unknown): value is GeneratorType {
  return typeof value === 'string' && (GENERATOR_TYPES as readonly string[]).includes(value);
}

/**
 * Common fields carried by every data item, regardless of its type.
 *
 * Downstream parsers can safely decode these fields without knowing the
 * concrete subtype.
 */
export interface Envelope {
  /** Unique, process-local identifier for this item. */
  readonly id: string;
  /** Discriminator: which kind of data item this is. */
  readonly type: GeneratorType;
  /** Unix epoch milliseconds when the item was produced. */
  readonly ts: number;
}
