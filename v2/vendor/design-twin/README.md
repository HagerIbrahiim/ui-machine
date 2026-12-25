# Design Twin: the measuring script

`scripts/verify-screen.js` compares a drawn screen with its Figma design. It is not our code: it comes, unchanged, from
the Claude Code plugin [its-magdy/design-twin](https://github.com/its-magdy/design-twin). The build image runs it with Bun.

Only this script is kept, because v2 uses nothing else of the plugin. To update it, copy the new file over it and run a
real screen: do not edit it here.
