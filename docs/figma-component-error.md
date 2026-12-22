# Known problem: a broken Figma component stops the job

**Status:** open. We changed no code for it. The right fix belongs in Design Twin, the tool that reads the design.

## What you see

The job stops at "getting the design from Figma" with:

```
error: in get_componentProperties: Component set for node has existing errors
```

## What is wrong in Figma

A component, such as a button, can have several versions, called variants. When its set of variants has an error, Figma
refuses to give the settings of any copy of it. The usual error is two variants with the same description:

| Variant | Description | |
|---|---|---|
| 1 | Size = Large, State = Normal | OK |
| 2 | Size = Large, State = Disabled | OK |
| 3 | Size = Large, State = **Normal** | Same as 1, so Figma cannot tell them apart |

The screen still looks fine. Only the settings are broken.

**Where we found it (22 December 2026):** the component `Support Button`, layer `60332:1034`, on the Mobil Care screen
`60332:858`. It comes from a shared library. It has two variants with the same name,
`Property 1=Default`. The designer can fix it by renaming one of them in the library.

## What to do today

In **your own copy** of the Figma file:

1. Select the broken component on the screen. For the screen above, it is `Support Button`.
2. Right-click it and press **Detach instance**. It keeps its look and becomes normal layers.
3. In UI Machine, press **Run again**.

> Tested on the screen above: after Detach, the design came out of Figma in 48 seconds, and the screen looks the same.

- **The error does not name the component.** Look for one that Figma marks with a variant error.
- **It is inside another component?** Detach the outer one first.
- **Better, for everyone:** ask the designer to fix the variants in the library.

## The real fix, in Design Twin

`figma-plugin/src/serialize.ts` reads the settings with no protection, so one error ends the whole export. The latest
version, 0.3.1, has the same lines:

```ts
if (node.type === "INSTANCE" && node.componentProperties) {
  const propEntries = Object.entries(node.componentProperties);
```

The fix catches the error, writes a warning that names the component, and goes on:

```ts
let instanceProps: ComponentProperties | null = null;
if (node.type === "INSTANCE") {
  try {
    instanceProps = node.componentProperties;
  } catch (e) {
    r.warn(`component properties of ${node.name} (${node.id}) left out: ${e instanceof Error ? e.message : e}`);
  }
}
if (instanceProps) {
  const propEntries = Object.entries(instanceProps);
```

`libraries.ts` in the same project already protects this read in the same way.

**We tested the idea** on the screen above, with version 0.2.0. The export finished in 91 seconds. The button kept its
size, colour, corners and shadow. Only its settings were left out.

## Next steps

1. Send this fix to [Design Twin](https://github.com/its-magdy/design-twin) as a pull request. **Not sent yet.**
2. When a version with the fix is out, change the version number in `v2/images/figma/Dockerfile` and build the image again.
3. Run the screen above again, then delete this page and its line in the setup guides.

We do not patch the tool from our own scripts: the patch could break with any new version, and it hides where the problem is.
