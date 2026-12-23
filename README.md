# Ridge Rider

An endless, procedurally generated mountain trail, ridden from the saddle of a Yamaha TW200.
Everything you see is drawn by code: no models or photos. It is meant to be tense: there is no steering help by default, so you can ride off the edge, and it keeps count of your miles and falls.

Watch for the wooden **Deep Woods** signs. They mark turn-offs onto narrow forest singletrack that loops back to the ridge.

Plank kickers sit on the straighter stretches of trail. In the air, throttle lifts the front wheel and brake drops it. Your longest jump is kept.

You can turn around anywhere there is room and ride back the way you came. Stopped with the brake held, you walk the bike backwards, which helps in tight spots.

## The city

Pick **Ride the city** on the start screen, press C, use the button in settings, or follow a **City Streets** sign off the trail. It never ends either: steep streets, traffic with working lights, curbs and curb cuts, stairs, ramps over parked cars, construction lots, parks with dirt mounds, parking lots, four-level garages you can ride to the roof, and shops you can enter through the glass. Puddles mirror the street, ripple and splash, and have less grip.

**Play:** open `index.html`. It is one self-contained file.

## Controls

| | Phone | Keyboard | Gamepad |
|---|---|---|---|
| Throttle | Drag up on the right pad | W | Right trigger |
| Brake | Drag down on the right pad | S or Space | Left trigger |
| Steer | Drag on the left pad | A / D | Left stick |
| Shift (manual) | + / − | E / Q | Bumpers |
| Look around | Drag the view | Drag, or click to capture the mouse | Right stick |
| Ride for me | In settings | R | Y / Triangle |

The gear icon (or Esc) opens settings and pauses the ride. It also holds Ride for me, Next scene, Golden hour, Sound and Fullscreen. Shortcuts: R, N, C, G, M, F.

## View modes

Normal, Ghost, Neon, Sepia film, Psychedelic, Black and white, Comic book, Night vision, Thermal and Retro pixels. Pick one in settings, or press V (X / Square on a gamepad) to cycle. Ghost lights up only what is moving, so the world goes dark when you stop. A switch in settings can also cut to it when you fall (off to start with).

## The bike

Primary 73/22, final drive 50/14, gears 34/12, 34/19, 29/22, 26/25 and 23/28, as in the Yamaha manual.
The engine is a real TW200 exhaust recording. Each firing was cut out, sorted by revs and throttle, and rebuilt into loops that follow the bike's rpm.
Settings can load your own exhaust recording, which follows the revs and stays in your browser.

## Editing

Change the files in `src/`, then run `python3 src/build.py --bump` to rebuild `index.html` with the next version number. The version shows on the start screen and in settings.

- `world.js` terrain, scenes, scatter (runs in a worker)
- `shaders.js` sky, water, mist, materials, lens
- `bike.js` TW200 cockpit, physics, engine sound
- `city.js` city blocks, traffic, water, glass and city riding
- `main.js` streaming, camera, rendering, controls

Uses [three.js](https://threejs.org) r160 (MIT licence), included in the file.
