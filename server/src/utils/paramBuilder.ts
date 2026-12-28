/**
 * ParamBuilder — safe, auto-incrementing SQL parameter builder.
 *
 * Eliminates manual `paramIndex++` tracking across query builders,
 * preventing off-by-one bugs that cause silent wrong data or crashes.
 *
 * Usage:
 *   const p = new ParamBuilder();
 *   p.add(projectId);                    // returns '$1'
 *   const urlPlaceholder = p.add(url);   // returns '$2'
 *   query(`SELECT * FROM t WHERE project_id = $1 AND url = ${urlPlaceholder}`, p.values);
 */
/** Safe, auto-incrementing SQL parameter builder for constructing queries. */
export class ParamBuilder {
  private idx = 0;
  private vals: unknown[] = [];

  /** Start with an initial index offset (e.g., 1 if $1 is already used externally). */
  constructor(startIndex = 0) {
    this.idx = startIndex;
  }

  /** Add a parameter value and return its $N placeholder string. */
  add(value: unknown): string {
    this.vals.push(value);
    return `$${++this.idx}`;
  }

  /** Current parameter index (the last $N used). */
  get index(): number {
    return this.idx;
  }

  /** All parameter values in order, suitable for passing to query(). */
  get values(): unknown[] {
    return this.vals;
  }
}
