const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "What this editor is",
    body: [
      "Forma is a flat mesh editor. A finished drawing stays a drawing. You do not rebuild it as a 3D model. Each layer becomes an ArtMesh: a sheet of triangles. The texture coordinates stay glued to the painting. Only the canvas positions of the vertices move.",
      "There is no depth buffer. Whatever is painted later sits in front. Draw order is a number, not a Z coordinate. If an arm must pass both in front of the body and behind it, you key that number, you do not hope a camera will sort it.",
      "The left column is parts and deformers. The middle column is the tool, the inspector, and the parameter sliders. The large area is the canvas. The bar under the canvas is zoom, the checker, mesh wires, and the status line. Read the status line. It tells you what the last click actually did.",
    ],
  },
  {
    title: "Open a model",
    body: [
      "File → Open, or Ctrl+O, reads a Forma project, a PSD, or a stack of images. You can also drop files on the canvas. A PSD should already have the moving pieces on their own layers: each eye, each brow, the mouth parts, the hair strands, the limbs. Layers that must move independently cannot share one bitmap.",
      "Help → Sample Model loads a built-in character so you can try the tools before you import anything. File → New, or Close, clears the document. The model is not deleted from your disk. Save writes a Forma JSON file. Save as… asks for a new name. Recent files are listed under File.",
      "If the canvas says it will be displayed after the model is loaded, nothing is open. Import or load the sample before you look for sliders.",
    ],
  },
  {
    title: "Parts",
    body: [
      "The Part tab is the layer tree. Click a row to select that mesh or deformer. The search box filters by name. The eye shows or hides everything. The lock stops a selected object from being dragged. The up and down arrows change draw order, which is the only thing that decides what paints in front.",
      "The rotation button adds a rotation deformer under the selection. The grid button adds a warp deformer. The wind button attaches a pendulum for hair, ribbons, or cloth. If nothing is selected, the new deformer is parented at the root.",
      "Edit → Select All selects the whole tree. Escape deselects. Delete removes the selection. Undo is Ctrl+Z and redo is Ctrl+Y. Undo remembers model edits, not every slider wiggle.",
    ],
  },
  {
    title: "The three workspaces",
    body: [
      "Modeling is where you build the range of motion. The parameter palette is a stack of sliders. Each slider is one thing the face or body can do, such as Angle X or Eye Open. You sculpt shapes at points on those sliders. Those shapes are keyforms.",
      "Animation replaces the job of the sliders with a timeline. You key the parameter values over seconds, then play them. Do not put a live face-tracking parameter into an idle loop. If the loop keys Angle X, it will fight the tracking later. Idle should move breath, a small body sway, a tail, or a glow.",
      "Form Animation is the hybrid. You can still sculpt a mesh on a frame without making that sculpt the permanent modeling default. Use it for a one-off pose in a scene. Use Modeling when the pose must exist at a parameter value forever.",
      "Switch from the top menus, from Window → Workspace, or from the workspace list in the toolbar. Window → Switch to Next Tab cycles them.",
    ],
  },
  {
    title: "Tools on the toolbar",
    body: [
      "Select clicks an ArtMesh or a deformer. Rotation deformer drags the pivot to move the center and drags the handle to turn it. Alt-drag moves the pivot without turning the art. Warp deformer drags cage points. Vertices inside the cage follow by bilinear interpolation. They do not slide off the painting.",
      "Art mesh turns on the wireframe. That is the triangle mesh. You are looking at vertices, not at a new drawing. Pan drags the view. The wheel zooms around the pointer. The house button fits the model. 1:1 on the bottom bar is actual size. Keyform stores the current pose on the armed parameter.",
      "Edit Level 1 selects whole objects. Level 2 shows deformer handles. Level 3 shows vertices. The Art mesh tool jumps to level 3. Rotation, warp, and keyform jump to at least level 2.",
    ],
  },
  {
    title: "Deformer hierarchy",
    body: [
      "Parents move children. Children should not also try to do the parent’s job. Build from large to small.",
      "A body rotation sits at the hips and owns Body X, Y, and Z. A torso warp under it does the breath and the shoulder shrug. A neck rotation pivots at the base of the skull for head tilt, which is Angle Z. A head warp, usually a dense grid, owns the cranium, the jaw line, and the ears for Angle X and Angle Y. Eyes, brows, nose, and mouth get their own cages inside the head. Those face cages should travel a little farther than the skull so the features have parallax instead of looking glued to the face.",
      "Modeling → VTuber rig builds that stack on the open model: body, torso, neck, head, and separate face cages, plus the usual parameters. It reuses those deformers if they already exist, then parents loose parts into them. After it runs, sculpt the keyforms. The command does not pose the face for you.",
    ],
  },
  {
    title: "Parameters and keyforms",
    body: [
      "A parameter is a named slider with a minimum, a default, and a maximum. Angle X is often −30 to 30. Eye open is often 0 to 1. The red mark is the current value. Click the parameter name to arm it. The armed parameter is the one that receives new keyforms.",
      "Select a rotation or warp deformer. Arm a parameter. Press Add 2 keyforms for the two ends, or Add 3 keyforms to keep a middle. Dots appear on the track. Click a dot. The slider jumps to that value. Sculpt with the rotation or warp tool. That shape is now stored only at that dot. Drag the slider. The editor blends the saved shapes. It does not invent a new drawing. It interpolates the vertices you already posed.",
      "Between two keys the blend is t = (value − left) / (right − left), then (1 − t) times the left shape plus t times the right shape. Form Animation → Linear interpolation is that blend. Extended interpolation bends the path so a turn does not collapse toward the center.",
      "The default value should be the rest pose. Edit → Reset parameters returns every slider to its default. Copy Parameter Value and Paste Parameter Value copy the numbers, not the mesh.",
      "For a head turn, link Angle X and Angle Y. Sculpt left, right, up, and down first. Then sculpt the four corners, or use the corner tool, so the far eye gets smaller and the near cheek does not cave in. A grid of only the four compass directions loses volume on the diagonals.",
    ],
  },
  {
    title: "Face, mouth, and eyes",
    body: [
      "Eyes need their own open parameter for each side if you want a wink. Key the open shape at 1 and the closed lid at 0. Eyeball X and Y are separate from the blink. If you key the blink on the same slider as the look direction, a blink will drag the pupil.",
      "Mouth open and mouth form are different. Open is the jaw drop. Form is smile, flat, and frown. A corner on both, at fully open plus smile, stops the open smile from looking like a stretched rest mouth. Brows usually get a Y parameter for raise and a form parameter for anger versus worry.",
      "The sample model already has these parameters. Load it, arm Eye Open or Mouth Open, and drag. That is the fastest way to see a keyform blend before you build your own.",
    ],
  },
  {
    title: "Physics",
    body: [
      "Physics is a damped pendulum. It reads a parent motion, usually a head or body angle, and writes an extra angle onto hair, a ribbon, or a sleeve. It does not collide with the body. If a strand cuts the cheek, the mesh or the draw order is wrong, not the gravity.",
      "Select the strand’s deformer and use the wind button in the Part tab, or open Modeling → Physics settings. Input is the parameter that drives it. Output is the deformer that swings. Length, gravity, delay, and wind change the period. A short pendulum is snappy. A long one sways after the head has already stopped.",
      "The physics step runs after the parameters and before the vertices are solved. Turn physics off from the tool details when you are sculpting, or the swing will move the cage while you try to pose it.",
    ],
  },
  {
    title: "Draw order, masks, and color",
    body: [
      "Draw order is an integer on the object. Higher paints later, which means in front. Key the draw order on a parameter when an arm must cross from behind the torso to in front of it. One static number cannot do both.",
      "A clip id masks a mesh with another mesh. Invert flips that mask. A gradient fade uses the mask’s bounds instead of a hard edge. This is not a Photoshop folder mask. If you need a soft cheek blush clipped to the face, put the blush on its own layer and set the face as the clip.",
      "Multiply color darkens. Screen color lightens. Both can be keyed, so a blush or a shadow can grow as the head turns. Opacity can be keyed the same way. Blend modes are normal, add, and multiply.",
      "Mirror copies a keyform across the paired side when a mirror partner exists. It is not a live symmetry brush for an asymmetrical painting. Use it for eyes and limbs that were drawn as a pair.",
    ],
  },
  {
    title: "Animation timeline",
    body: [
      "Switch to Animation. The parameter column becomes a dope sheet. The play button runs the clock. The length is the duration in seconds. Frame step 1 is every frame. Step 2 or 3 holds poses the way limited animation does.",
      "Click a time and set the sliders, then store a key. Keys are poses of parameter values, not new paintings. The graph blends them. Onion skin shows the neighbor frames. Track trajectory draws the path of a dragged point. Clear throws that path away.",
      "Animation → Idle loop keys breath and a small sway, and leaves Angle X, Angle Y, eye open, and mouth open alone so live tracking can own them. Wave hotkey is a short one-shot. Export motion writes a motion file. Loop the idle in the tracking app. Leave the wave unlooped, with a short fade in and fade out, about a third of a second, so it can leave tracking and come back.",
    ],
  },
  {
    title: "Export",
    body: [
      "File → Export Image/Video writes the current frame as a PNG, a PNG sequence, a GIF, or a WebM. The sequence uses the timeline. A looping export can drop the last frame so the first pose is not held twice.",
      "Modeling → Export Forma runtime writes the model package the runtime reads: the mesh, the parameters, the physics, and the textures. Export expressions writes one expression file per toggle such as blush or tears. Those are offsets, not full animations.",
      "For a live rig you want the runtime model, the physics, the expression toggles, and a separate idle motion. For a stream overlay you want a video with transparency, WebM or a PNG sequence, not the runtime file.",
      "Gather files, in Tool Details, packs the project and a name table into one download. Save is still the project you reopen. The runtime export is the package another program plays.",
    ],
  },
  {
    title: "Custom, Reset, and the Windows build",
    body: [
      "Light and Dark are the two plain themes. Custom opens the full look: lighter and darker color sets, every color row, opacity for the menu bar, panels, fields, and canvas, a solid, checker, or picture background, and repeating designs such as hearts, stars, and dots. The design tiles the canvas and a faint copy of the window. Panels stay opaque enough to read.",
      "Pattern size scales both the checker and the design. Type size and corner radius are in the same window. A saved theme is a name in that window. It is not the Light or Dark button.",
      "Reset, immediately after Help, puts colors, design, opacity, type size, and the panel layout back to the original defaults. It does not throw away the open model.",
      "File and Help show the current Windows update by name. That file is the desktop build of this same editor. Each time the editor changes, the next file is the next update number. If Windows says the publisher is unknown, choose More info, then Run anyway. The file is not code-signed.",
    ],
  },
  {
    title: "Samsung and other Android phones",
    body: [
      "File or Help → Samsung Update 1 downloads an install file for a Samsung phone, tablet, foldable, or DeX desktop. Open the file from the notification or from My Files. If Galaxy says the install is blocked, go to Settings, find Install unknown apps, allow the app you used to open the file, and open it again. The file is not from the Galaxy Store and it is not code-signed.",
      "The phone layout puts the canvas on top and the panels on the bottom. Canvas hides those panels so you can draw with a finger or an S Pen. Panels brings them back. Part, Deformer, Parameter, Inspector, Log, and Guide are the bottom tabs. A wide window, a tablet in landscape, or Samsung DeX uses the same side columns as the desktop editor.",
      "The screen stays inside the rounded corners and the gesture bar. Dropping a file still works: File → Open, or the import control, reads a PSD, images, or a Forma project from the phone. Pinch-zoom of the page is turned off so a tap does not jump the whole editor. Zoom the model with the slider under the canvas.",
      "A foldable can be closed to the phone layout and opened flat to the wide layout. DeX is just a large window of the same app. Nothing in the rig changes between them.",
    ],
  },
  {
    title: "A practical order of work",
    body: [
      "Import the PSD with separate layers. Load it and turn on mesh wires once so you trust the triangles. Add the body, torso, neck, and head deformers, large to small, or run VTuber rig once. Key the head on Angle X and Angle Y, including the corners. Key the eyes, brows, and mouth on their own sliders. Parent hair and cloth and add pendulums. Key draw order anywhere two parts must swap. Then leave Modeling.",
      "In Animation, key only ambient motion for an idle. Export the runtime model, the expressions, and the motion as three separate things. Play the idle in a loop. Play the wave once. Do not key the tracked sliders inside the loop.",
      "When the canvas feels wrong, check three things before you add more keys. Is the parent deformer fighting the child? Is the draw order a single number that needs to be keyed? Is physics still running while you sculpt? Most stiffness is one of those three.",
    ],
  },
];

export function GuidePanel() {
  return (
    <article className="min-h-0 flex-1 overflow-auto bg-field px-3 py-2 text-base leading-relaxed">
      <h2 className="text-base font-semibold">Guide</h2>
      <p className="mt-1 text-muted">How to rig, animate, and export. Scroll this tab. It stays here while you work.</p>
      {SECTIONS.map((section) => (
        <section key={section.title} className="mt-4">
          <h3 className="font-semibold">{section.title}</h3>
          {section.body.map((paragraph) => (
            <p key={paragraph.slice(0, 48)} className="mt-2">
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </article>
  );
}
