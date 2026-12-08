/** A message safe to show on the desk. It names what to fix, not a stack. */
export class DeskError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeskError';
  }
}
