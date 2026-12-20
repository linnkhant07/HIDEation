# Your own wall textures

Put an image here named after a wall material and it replaces the built-in pattern, for example `band-sand.jpg`. Works with `.jpg`, `.jpeg`, `.png`, `.webp` and `.avif`. Delete the file to get the built-in pattern back.

The image shows the whole wall from floor to ceiling (3.4 m), and repeats along it, so its left and right edges must match. The material names, and how many metres wide one copy is, are in [walls.ts](../walls.ts). Which room gets which material is in [tower/finishes.ts](../../../shared/src/tower/finishes.ts).
