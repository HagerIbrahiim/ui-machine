import { Masker } from './mask.ts';

export interface Logger {
  /** A main stage, shown as a step on the progress page. */
  step(name: string): void;
  info(line: string): void;
}

/** Every line goes through the masker before it leaves this object. */
export class MaskedLogger implements Logger {
  constructor(
    private readonly masker: Pick<Masker, 'mask'>,
    private readonly sink: (kind: 'step' | 'info', line: string) => void,
  ) {}

  step(name: string): void {
    this.sink('step', this.masker.mask(name));
  }

  info(line: string): void {
    this.sink('info', this.masker.mask(line));
  }
}

export function consoleSink(kind: 'step' | 'info', line: string): void {
  const time = new Date().toISOString().slice(11, 19);
  console.log(kind === 'step' ? `${time} ▶ ${line}` : `${time}   ${line}`);
}
