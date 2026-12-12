# 2.5

Forma is a browser studio that animates a finished 2D illustration in place. Pieces stay flat drawings. Motion comes from bending those drawings, not from rebuilding them as a 3D model.

## How the motion works

1. **Layer separation.** A PSD (or a stack of PNGs) puts each movable piece on its own layer: eyes, brows, mouth, hair strands, limbs. Import turns every layer into an **ArtMesh** — a textured grid of triangles.
2. **Deformers.** A **rotation deformer** swings a whole branch around a pivot (head, iris, ribbon). A **warp deformer** is a cage: moving its corners stretches everything bound inside it, the way a free-form lattice does, without touching every vertex by hand.
3. **Parameters and keyforms.** Sliders such as Angle X / Y / Z, eye open, and mouth form are just numbers. At chosen values you save a **keyform** (a pose of the deformer or mesh). In between those keys the engine blends the shape, so a head turn or an “Oh” mouth is a smooth tween, not a new drawing.
4. **Physics.** Hair, ribbons, and cloth can be springs driven by a parent’s motion. Stiffness, damping, and inertia make them lag, swing, and settle instead of sticking to the head.

Paint order is the depth. There is no depth buffer. Parts that should pass in front of others are simply drawn later, which is what keeps the original line and color.

## Try it

The studio opens on **Mira**, a sample rig with head angles, blink, mouth shapes, breath, and swinging hair.

- Drag the viewport in **Perform** and the head and eyes follow the pointer.
- Expression chips (including **Oh**) jump several parameters at once.
- **Rig** lets you select a deformer, drag its pivot or warp cage, and press **Key** to store that pose on the active parameter.
- **Wire** draws the mesh. **Import PSD** or a folder of PNGs builds meshes from your own layers. **Export** writes the rig as JSON.

## Run

```bash
npm install
npm run dev
```

The dev server listens on port 8080.

## Layout

| Path | Role |
| --- | --- |
| `src/lib/live/types.ts` | ArtMesh, deformers, parameters, physics |
| `src/lib/live/evaluate.ts` | Keyform blend, parent chain, spring step |
| `src/lib/live/psd.ts` | PSD layer reader |
| `src/lib/live/sample.ts` | Mira, the built-in character |
| `src/components/studio/` | Viewport, layer tree, sliders |
