/** A direction may end in a command ("Check them: crest validate /x"); show it as code to copy. */
const COMMAND = /^(.*?):\s+((?:docker|crest|uv|cd|git)\b.*)$/;
const TRAILING_PAREN = /^(.*?)\s*\(On a development machine:\s*(.*)\)$/;

export function splitStep(step: string): { text: string; command: string } {
  const dev = TRAILING_PAREN.exec(step);
  if (dev) return { text: `${dev[1]} On a development machine, run:`, command: dev[2] ?? '' };
  const m = COMMAND.exec(step);
  return m ? { text: `${m[1]}:`, command: m[2] ?? '' } : { text: step, command: '' };
}
