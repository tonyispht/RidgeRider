# Ridge Rider

An endless, procedurally generated mountain trail, ridden from the saddle of a Yamaha TW200.
Everything is drawn by code: no models, photos or sound files.

**Play:** open `index.html`. It is one self-contained file.

## Controls

| | Phone | Keyboard | Gamepad |
|---|---|---|---|
| Throttle | Drag up on the right pad | W | Right trigger |
| Brake | Drag down on the right pad | S or Space | Left trigger |
| Steer | Drag on the left pad | A / D | Left stick |
| Shift (manual) | + / − | E / Q | Bumpers |
| Look around | Drag the view | Drag, or click to capture the mouse | Right stick |
| Ride for me | Motorcycle button | R | Y / Triangle |

N next scene, G golden hour, M sound, F fullscreen, H hide the controls.

## The bike

Primary 73/22, final drive 50/14, gears 34/12, 34/19, 29/22, 26/25 and 23/28, as in the Yamaha manual.
The exhaust note is synthesised in `src/bike.js` for a 196 cc four-stroke single.
Settings can load your own exhaust recording, which follows the revs and stays in your browser.

## Editing

Change the files in `src/`, then run `python3 src/build.py` to rebuild `index.html`.

- `world.js` terrain, scenes, scatter (runs in a worker)
- `shaders.js` sky, water, mist, materials, lens
- `bike.js` TW200 cockpit, physics, engine sound
- `main.js` streaming, camera, rendering, controls

Uses [three.js](https://threejs.org) r160 (MIT licence), included in the file.
