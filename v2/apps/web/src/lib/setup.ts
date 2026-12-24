import 'server-only';
import { hasProblems } from '@uim/auth';
import { hasPlugin } from '@uim/store';
import { hasClaude } from './claude';
import { machine } from './server';

export type SetupId = 'claude' | 'figma' | 'project' | 'screen';

export interface SetupStep {
  id: SetupId;
  title: string;
  why: string;
  action: string;
  href: string;
  done: boolean;
}

/** The way from a new account to the first screen. The order is only advice, except for the last step. */
export async function setupSteps(userId: number): Promise<SetupStep[]> {
  const { sql, access } = machine();
  const [claude, figma, { projects, ...problems }, [row]] = await Promise.all([
    hasClaude(userId),
    hasPlugin(sql, userId),
    access.myProjects(userId),
    sql<Array<{ any: boolean }>>`SELECT EXISTS (SELECT 1 FROM jobs WHERE user_id = ${userId}) AS any`,
  ]);
  return [
    {
      id: 'claude',
      title: 'Connect Claude',
      why: 'Your screens are built with your own Claude subscription. It takes one minute.',
      action: 'Connect Claude',
      href: '/accounts',
      done: claude,
    },
    {
      id: 'figma',
      title: 'Connect Figma',
      why: 'A free plugin reads the frames you link. About three minutes, once only.',
      action: 'Connect Figma',
      href: '/figma-plugin',
      done: figma,
    },
    {
      id: 'project',
      title: 'Add your project',
      why: 'Pick the repo where the code of your screens goes.',
      action: 'Add a project',
      href: '/projects/add',
      // Problems are only reported for projects that exist: hidden for now is not the same as never added.
      done: projects.length > 0 || hasProblems(problems),
    },
    {
      id: 'screen',
      title: 'Build your first screen',
      why: 'Paste a frame link, give the screen a name, press Build.',
      action: 'Start the first screen',
      href: '/screens/new',
      done: row!.any,
    },
  ];
}
