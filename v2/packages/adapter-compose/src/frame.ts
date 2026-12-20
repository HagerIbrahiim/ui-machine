import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

interface DtNode {
  id: string;
  name?: string;
  hidden?: boolean;
  box?: { w: number; h: number };
  children?: DtNode[];
}

export interface FrameSize {
  width: number;
  height: number;
  statusBar: number;
}

const STATUS_BAR = /status ?bar/i;

/** Size of the frame, and the height of a drawn status bar, if the designer put one in the frame. */
export async function readFrameSize(repoDir: string, screenFile: string): Promise<FrameSize> {
  const data = JSON.parse(await readFile(join(repoDir, screenFile), 'utf8')) as { nodes: DtNode[] };
  const frame = data.nodes[0];
  if (!frame?.box) throw new Error(`${screenFile} has no frame box`);
  let statusBar = 0;
  const scan = (n: DtNode) => {
    if (n.name && STATUS_BAR.test(n.name) && !n.hidden && n.box)
      statusBar = Math.max(statusBar, Math.round(n.box.h));
    n.children?.forEach(scan);
  };
  scan(frame);
  return { width: Math.round(frame.box.w), height: Math.round(frame.box.h), statusBar };
}
