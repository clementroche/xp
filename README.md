# xp

One experiment a day. Each lives in its own folder and runs without a build step:

```sh
npx serve .
```

`main` is published at https://daily-xp-gamma.vercel.app. A new experiment needs a line in `index.html`, the home page, and one in this table.

| Date | Experiment |
| --- | --- |
| 2026-12-22 | [latex](./latex), a noise-driven blob of natural latex with pointer ripples. WebGPU remake of the one made for Cobo in 2019 |
| 2026-12-23 | [substance](./substance), a thick green liquid that pours into a glass vial on scroll, in a liminal lab |
| 2026-12-24 | [pursuit](./pursuit), a gold statue that flashes on the beat, then shatters. WebGPU port of the [three.js pen](https://codepen.io/ClementRoche/pen/oJWGGQ) made for Gesaffelstein's Pursuit. The statue is [Satyr And Nymph Statue](https://sketchfab.com/3d-models/satyr-and-nymph-statue-10a13a5defbe4873a9ce677b6d33c7f2) by [artfletch](https://sketchfab.com/artfletch), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), its texture turned into relief. Plays that track, drop an audio file on the page to use another from then on, in your browser only |
| 2026-12-25 | [petals](./petals), an endless valley of flowers with a river through it, that scroll flies along. The pointer blows on it like wind, and a click starts the sound. Scrolls with [Lenis](https://lenis.dev). It grew out of the field of [The Lasting Petals of Palestine](https://the-last-petals-of-palestine.vercel.app), 2024, an initiative by David Fiz, with Andie Wexler, Alan Alanis, Yousef Alhaddad and Nic Wands |
| 2026-12-25 | [moebius](./moebius), a Moebius drawing that tears under the pointer, down to the paper and a grey print, then heals. WebGPU port of the [OGL sandbox](https://83xn5.csb.app/), which still hosts the drawing and the paper |
| 2026-12-26 | [vhs](./vhs), solids of dark glass with white edges that float around the logo of a fake TV channel, on a worn VHS tape. The pointer shoves them, hard hits shake the tape, and a click knocks the player. WebGPU, after the hero that [basement.studio](https://2021.basement.studio/) had in 2021 |
| 2026-12-26 | [momo-romo](./momo-romo), a paper room where Momo walks and jumps with the keyboard while Romo, a cloud, follows the pointer. Together they repair a broken bowl with gold, in time with the music. WebGPU remake, for one player, of the first level of [momo-romo](https://github.com/damienmontastier/momo-romo), 2019, a game for a computer and a phone made with [Damien Montastier](https://github.com/damienmontastier). The drawings, the sounds and the bowl come from it |
| 2026-12-27 | [kintsugi](./kintsugi), a bowl of Japanese porcelain in seven pieces, to put back together and repair with gold. The bowl is a real one: its shape, its drawings and its biggest crack come from four photos. WebGPU, the light is ray traced into maps and settles over time. After the bowl of [momo-romo](./momo-romo) |
| 2026-12-29 | [particles](./particles), a sphere made of 131,072 specks of red, green or blue light in the dark. They add up where they overlap, up to white. The pointer brushes them off, a click blows them away, and they come back. WebGPU |
| 2026-12-29 | [outline](./outline), objects that are never drawn, only their outline is, written in text that flows along it. Drag to turn them, click for the next one, and type your own text. WebGPU, after the text that follows curves on the site of [Thesis](https://thesis.darkroom.engineering/). The font is [Archivo](https://github.com/Omnibus-Type/Archivo), [OFL 1.1](./outline/font/LICENSE) |
| 2026-12-29 | [earth](./earth), the globe drawn by its land alone: 131,072 specks of red, green or blue light, each one a piece of land, and nothing where the water is. Drag to turn it, the pointer brushes the land off and a click blows it away. WebGPU, after [particles](./particles). The land mask is made from the [Blue Marble](https://visibleearth.nasa.gov/collection/1484/blue-marble) of NASA, as it comes with [WorldWind](https://github.com/NASAWorldWind/WebWorldWind) |
| 2026-12-30 | [relief](./relief), a topographic map of the Earth as bare rock, without its water or its ice. Contours follow the mountains, the ocean floor and the trenches, black is sea level and red the borders of the tectonic plates. Drag to turn the globe, a click unrolls it into a flat map, and the wheel gets closer. `?look=clay` shows the same relief in clay, 40 times higher than the real one. WebGPU. The heights come from the [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) of Mapzen and the plates from Peter Bird, see the [sources](./relief/SOURCES.md) |
