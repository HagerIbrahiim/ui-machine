type Asset = { file: string; base64?: string; text?: string; kind?: string };
type Frame<A> = { nodeId: string; assets: A[] };

export function pack<S extends { frames: Frame<Asset>[] }>(
  sent: S,
): Omit<S, 'frames'> & {
  frames: Frame<Omit<Asset, 'base64'> & { picture?: number }>[];
  pictures: string[];
};

export function retryLostConnection<T>(
  read: () => Promise<T>,
  sleep: (ms: number) => Promise<unknown>,
  tries?: number,
): Promise<T>;
