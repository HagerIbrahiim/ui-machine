import 'server-only';
import { figmaState, type FigmaState } from './figma-state';

/** What the Accounts page shows. The Figma login itself stays in the Figma box. */
export interface FigmaView {
  state: FigmaState;
  /** The box's screen, where the person signs in. */
  screenUrl: string;
}

export async function figmaView(): Promise<FigmaView> {
  const screen = new URL('/vnc.html', process.env.UIM_FIGMA_SCREEN_URL ?? 'http://localhost:6080');
  screen.search = 'autoconnect=1&reconnect=1&view_only=0&resize=scale';
  return {
    state: await figmaState(process.env.UIM_FIGMA_BOX_URL ?? 'http://localhost:7080'),
    screenUrl: screen.toString(),
  };
}
