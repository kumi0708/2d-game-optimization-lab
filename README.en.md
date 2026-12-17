# Lantern Vale — 2D Game Optimization Lab

[日本語](README.md)

A browser game where you can switch 14 two-dimensional game optimization techniques on and off while you play, and see what each one does.

### ▶ [Play in your browser](https://kumi0708.github.io/2d-game-optimization-lab/?lang=en)

[![Gameplay](docs/images/hero.jpg)](https://kumi0708.github.io/2d-game-optimization-lab/?lang=en)

Written in plain WebGL2 and JavaScript, with no libraries, no build step and no image files.

![Switching to the editor view](docs/images/demo.gif)

Press `V` for the editor view to see behind the scenes. Only the part of the world around the camera is loaded. The small window shows the player's screen at the same moment.

## How to play

Light the five beacons to bring morning back to the vale. Stand at the foot of a beacon for three seconds to light it.

| Input | Action |
|---|---|
| WASD / arrows | Move |
| Mouse | Aim and shoot |
| Space | Dash |
| V | Editor view |
| L | Toggle the optimization lab |
| Touch | A stick appears where you touch. Aiming and firing are automatic; a second finger dashes |

Gems add more shots, and glowing moonberries restore health. To just watch, open the [auto tour](https://kumi0708.github.io/2d-game-optimization-lab/?play=tour&lang=en).

| Forest | Beacon at dusk |
|---|---|
| ![Forest](docs/images/scene-forest.jpg) | ![Dusk](docs/images/scene-dusk.jpg) |
| **Farm by day** | **Lake** |
| ![Day](docs/images/scene-day.jpg) | ![Lake](docs/images/scene-lake.jpg) |

## The optimization lab

![The optimization lab](docs/images/lab-en.jpg)

The panel on the right switches each technique on and off. Click a technique's name to overlay what it is doing. You can raise the load to 2,000 enemies and three times the rain.

## The 14 techniques

Each one does one of three things.

```mermaid
flowchart LR
  A["Work in a frame"] --> B["Draw less<br>1–5"]
  A --> C["Update less<br>6–11"]
  A --> D["Load and allocate less<br>12–14"]
```

In the comparisons below, the left side is off and the right side is on, captured in the same place under the same conditions.

## Draw less

### 1. Frustum culling

Trees, houses, villagers and enemies that don't touch the camera rectangle are dropped before they reach the draw list. Whole chunks go first, then each remaining sprite is tested by its bounds. The bounds include shadow length and wind sway, so shadows never vanish at the screen edge.

![Frustum culling](docs/images/t-culling.jpg)

*Green boxes were drawn, red boxes were dropped. The player view in the corner is the same either way.*

```js
if (!enabled || touchesView(view, e)) out.push(e);
```

[`src/techniques/01-frustum-culling.js`](src/techniques/01-frustum-culling.js)

### 2. Texture atlas

Over 130 kinds of sprites are shelf-packed into one texture at startup. Each texture switch forces a new draw call, so with a single texture every sprite (shadows, trees, people, bullets, rain) goes out in one instanced draw. Turned off, the same art is drawn from separate textures.

![Texture atlas](docs/images/t-atlas.jpg)

*Colors mark draw calls: many with the atlas off, one with it on.*

```js
// a different texture from the previous sprite starts a new draw call
if (useAtlas ? !last : last !== sprite) ranges.push(sprite, n);
```

The actual atlas. There are no image files; everything down to single leaves is painted by code ([`src/art.js`](src/art.js)).

![atlas](docs/images/atlas.jpg)

[`src/techniques/02-texture-atlas.js`](src/techniques/02-texture-atlas.js)

### 3. Tilemap

The ground packs 16×16 tiles into one static buffer, sent to the GPU once when the chunk loads. Turned off, every tile is its own JavaScript object and is re-packed and re-sent each frame. Edges between water, road, cobble and soil come from terrain weights at the four tile corners, blended in the shader.

![Tilemap](docs/images/t-tilemap.jpg)

*Each small cell on the left is a tile re-sent every frame.*

[`src/techniques/03-tilemap.js`](src/techniques/03-tilemap.js)

### 4. Overdraw trimming

Foreground leaves, mist and light shafts are 8 layers. Turned off, each is a mostly transparent full-screen quad; turned on, the quad is cut to its content. The shader runs on transparent pixels too, so the same picture can cost very different amounts of shading.

![Overdraw trimming](docs/images/t-overdraw.jpg)

*A heatmap of how often each pixel was shaded, from blue (few) to red (many).*

[`src/techniques/04-overdraw-trim.js`](src/techniques/04-overdraw-trim.js)

### 5. Static layer baking

Each chunk holds around 130 flowers, tufts and pebbles that never move. They are drawn once into two 768×768 textures (color and normals) when first seen, then shown as one quad per chunk. Because normals are baked too, lantern light still shades them correctly. An LRU cache of 24 chunks keeps VRAM bounded.

![Static layer baking](docs/images/t-bake.jpg)

*Red boxes are decorations drawn one by one; yellow boxes are baked chunks.*

[`src/techniques/05-static-bake.js`](src/techniques/05-static-bake.js)

## Update less

### 6. Animation culling

Villagers, sheep and enemies outside the view stop advancing their walk frames, then pick up from the same frame when they return.

![Animation culling](docs/images/t-anim.jpg)

*Green dots are animating, gray dots are paused.*

[`src/techniques/06-animation-culling.js`](src/techniques/06-animation-culling.js)

### 7. Update throttling

Of 2,000 NPCs, those within 740 units of the player think every tick. Farther ones choose a destination or flee only every 10th tick, and walk the whole elapsed time in one go on their turn. 740 sits just past the screen's half diagonal, so the coarse steps stay out of sight.

![Update throttling](docs/images/t-throttle.jpg)

*Inside the blue circle, everyone thinks every tick. The graph shows thinks per tick.*

```js
if (dx * dx + dy * dy < NEAR * NEAR) return true;   // near: every tick
return (tick + id) % EVERY === 0;                  // far: every 10th tick, offset by id
```

Without the id offset, every far NPC thinks on the same tick. The average looks fine, but every 10th tick spikes and shows up as a stutter. Left: no offset. Right: offset by id.

![stagger](docs/images/t-stagger.jpg)

[`src/techniques/07-update-throttling.js`](src/techniques/07-update-throttling.js)

### 8. Sleeping physics bodies

Pumpkins and barrels run on a small circle physics solver. A body that has barely moved for 0.5 s goes to sleep and leaves the simulation, then wakes the moment the player, a bullet or another body touches it.

![Sleeping physics bodies](docs/images/t-sleep.jpg)

*Orange rings are simulated, blue rings are asleep.*

[`src/techniques/08-sleeping-bodies.js`](src/techniques/08-sleeping-bodies.js)

### 9. Catch-up simulation

Moonberries grow one stage every 18 seconds. Unloaded farms stop updating and only remember the time, then advance by the whole gap in one call when they load. Ticking and catching up share the same function, so the results match (test 09).

![Catch-up simulation](docs/images/t-catchup.jpg)

*Yellow farms are paused and show how long for.*

```js
onLoad(now) { for (const c of crops) advanceCrop(c, now - unloadedAt); }   // catch up in one call
tick(dt)    { for (const c of crops) advanceCrop(c, dt); }                 // same function
```

[`src/techniques/09-catch-up.js`](src/techniques/09-catch-up.js)

### 10. Dirty flags

HUD values such as gems and the total are recomputed only when something changes them: picking up a gem, defeating an enemy. DOM writes follow the same rule.

![Dirty flags](docs/images/t-dirty.jpg)

*A scene where the value changes 3 times in 120 frames. Both show the same numbers.*

```js
get() {
  if (dirty) { value = compute(); dirty = false; }
  return value;
}
```

[`src/techniques/10-dirty-flag.js`](src/techniques/10-dirty-flag.js)

### 11. Spatial grid

Answering “who is near me?” by checking everyone grows with the square of the enemy count. The world is split into 40-unit cells and each query looks only at the cells around it. Enemy separation, bullet hits and fleeing villagers all use it. Storage is reused arrays, so rebuilding every tick allocates nothing.

![Spatial grid](docs/images/t-grid.jpg)

*Lines connect one enemy to everyone it has to check.*

```js
for (const cell of cellsAround(x, y))          // only nearby cells
  for (const p of cell) if (dist2(p, me) <= r * r) out.push(p);
```

[`src/techniques/11-spatial-grid.js`](src/techniques/11-spatial-grid.js)

## Load and allocate less

### 12. Chunk streaming

The 16,384-unit world is cut into 1,024 chunks of 512 units, and only those within 256 units of the screen are loaded. Placement is random but seeded by chunk coordinates, so a dropped chunk comes back looking the same.

![Chunk streaming](docs/images/t-stream.jpg)

*Green chunks are loaded; the dashed blue box is the loading area.*

[`src/techniques/12-chunk-streaming.js`](src/techniques/12-chunk-streaming.js)

### 13. Object pooling

Spent bullets and sparks are kept and reused by later shots. In JavaScript this also means less garbage, so the GC has less reason to interrupt. Every field is reset on the way out, so nothing leaks from an object's previous life.

![Object pooling](docs/images/t-pool.jpg)

*The grid is the pool: sparks in green, bullets in yellow, spares in gray.*

```js
const o = free.pop() ?? make();   // reuse, or make a new one
reset(o, ...args);                // wipe every field from its last life
```

[`src/techniques/13-object-pool.js`](src/techniques/13-object-pool.js)

### 14. Camera-local weather

Raindrops exist only around the camera. Drops keep world coordinates and only those leaving the area wrap to the other side, so rain doesn't stick to the camera when you run. The area extends below the view by the fall distance to keep drops still in the air.

![Camera-local weather](docs/images/t-weather.jpg)

*Blue dots are raindrops. The rain you see on screen is the same either way.*

[`src/techniques/14-camera-weather.js`](src/techniques/14-camera-weather.js)

## Measurements

The lab's Measure button runs the same test on your machine. These numbers are from an Apple M2 in headless Chrome at 1280×720, in the village square with 1,000 enemies. Each row alternates one technique on and off while the other 13 stay on.

| # | Technique | Counted | ON | OFF | CPU ms ON | CPU ms OFF |
|--:|---|---|--:|--:|--:|--:|
| 1 | Frustum culling | sprites drawn | 1,054 | 3,645 | 1.63 | **2.57** |
| 2 | Texture atlas | draw calls | 19 | 2,121 | 1.99 | **4.44** |
| 3 | Tilemap | tiles re-sent per frame | 0 | 2,121 | 1.86 | 1.87 |
| 4 | Overdraw trimming | foreground px shaded | 586,229 | 7,372,800 | 1.81 | 1.81 |
| 5 | Static layer baking | decorations drawn one by one | 0 | 336 | 1.83 | 1.83 |
| 6 | Animation culling | characters animated | 947 | 3,000 | 1.82 | 1.95 |
| 7 | Update throttling | NPC thinks per tick | 332 | 2,000 | 1.85 | **2.36** |
| 8 | Sleeping physics bodies | bodies stepped | 0 | 360 | 1.84 | 2.01 |
| 9 | Catch-up simulation | crops updated per tick | 70 | 420 | 1.83 | 1.82 |
| 10 | Dirty flags | HUD recomputes in 240 frames | 158 | 240 | 1.81 | 1.82 |
| 11 | Spatial grid | distance checks per tick | 60,182 | 1,333,833 | 1.79 | **3.90** |
| 12 | Chunk streaming | chunks loaded | 12 | 1,024 | 1.85 | **2.58** |
| 13 | Object pooling | objects created in 240 frames | 23 | 1,381 | 1.84 | 1.84 |
| 14 | Camera-local weather | raindrops | 551 | 107,374 | 1.83 | **4.00** |

- **Times are CPU only**: the mean per frame for updating and issuing draw commands. GPU time is not included. Bold marks techniques that were at least 20% slower when off.
- **Some techniques made no difference to the time at this scale.** Tilemap, overdraw, baking, catch-up, dirty flags and pooling all did less work for about the same CPU time. Overdraw trimming and baking mainly save GPU work, which this table can't show.
- **The biggest wins** were the atlas, the spatial grid, the rain and culling. Measure first, then fix what is actually slow.

### Why three switches can't all be off

With culling, the atlas and streaming all off, one frame takes about 190,000 draw calls. During development that froze the tab for tens of seconds, so the game turns streaming back on when all three would be off.

## How the picture is made

Each frame is built in four stages. Normal maps are derived from the sprite colors on the GPU, so light from lanterns and bullets follows the surface.

![Rendering stages](docs/images/pipeline.jpg)

```mermaid
flowchart LR
  S["Ground, decorations,<br>sprites"] --> G["G-buffer<br>color / normal + emissive"]
  G --> L["Add point lights<br>up to 1,024"]
  G --> C["Composite<br>ambient, moonlight, fog"]
  L --> C --> F["Foreground leaves, mist"] --> B["Bloom"] --> O["Tone mapping<br>grading, vignette"]
```

| Element | Method |
|---|---|
| Trees, houses, people | Painted with Canvas 2D at startup. Each tree layers hundreds of leaves, colored by how the light falls |
| Normal maps | Gradients of opacity and brightness at four radii, combined |
| Shadows | The same sprite, sheared away from the moon |
| Water | Moving ripples, shoreline foam and glints computed from noise in the shader |
| Wind | The vertex shader sways sprites more the higher up they are |

## Run it locally

With Node.js there is nothing to install.

```bash
npm start
```

Then open `http://localhost:8123/`.

```bash
npm test
```

There are 14 tests, one per technique. They check that optimizing doesn't change the result: the spatial grid finds the same neighbors as checking everyone, and catching up in one call matches ticking every frame.

## Files

```
index.html            entry point
src/
  techniques/         the 14 techniques, one file each
  game.js             game logic and where each technique plugs in
  renderer.js         WebGL2 rendering
  shaders.js          GLSL
  art.js              sprite and ground art
  terrain.js          terrain, villages and tree placement
  lens.js             technique overlays
  bench.js            measurements
test/                 one test per technique
tools/capture.mjs     generates this README's images and numbers
```

Code comments are in Japanese.

## Reference

The 14 techniques come from SpriteCook's article [14 ways to keep your FPS up as your game grows](https://www.spritecook.ai/blog/game-optimization-culling-pooling-chunk-streaming), which explains them in Godot. The code and art here were written independently for WebGL2. This project is not affiliated with SpriteCook.

## License

[MIT](LICENSE)
