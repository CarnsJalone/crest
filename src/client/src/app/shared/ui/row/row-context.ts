/** What a `crest-row` tells the control inside it: the ids that name and describe it. */
export abstract class RowContext {
  abstract readonly controlId: string;
  abstract readonly labelId: string;
  /** Space-separated ids of the hint and problem lines; null when there are none. */
  abstract describedBy(): string | null;
  abstract invalid(): boolean;
}
