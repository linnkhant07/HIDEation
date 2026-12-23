# Office Building: the main map

Office Building is the main map: five floors, 60 × 40 m each, and an outdoor rooftop (R) above them. It is separate from the original three-floor map, now called **Test Map**, and shares no layout with it. Ark owns the layout.

**Status:** all five floors and the rooftop are finished. The floor plans are in [office-tower/plan.html](office-tower/plan.html). The approved six-level plan, with the rooftop, its hiding areas and the vertical overview, is in [office-tower/six-levels.html](office-tower/six-levels.html). Both open in any browser.

## The rooftop (R)

The rooftop is an open deck on the roof slab, 20 m up, with the city around it. All three staircases carry on up from floor 5 into a stair house each, and both elevators stop there: their sixth button reads **R**, and so do the displays. Each stair house is marked **R** outside and on the half landing below, and has no FLOOR sign; the lift lobby's sign reads **ROOFTOP**. The top of each staircase is closed by a stairwell wall from the floor to the stair house ceiling. Inside, the elevator system still counts floors by number (R is floor index 5); only the label differs.

- **Edges:** a 1.1 m concrete parapet all round, and over the garden 0.5 m of concrete with glass and a rail up to 1.2 m. Players step up at most 0.25 m and cannot jump, so nobody gets over, and nothing they could step onto stands within 1.5 m of the edge. There are no invisible walls. A metal coping caps the parapet and a yellow and black hazard stripe runs along the deck beside it; at each corner the stripes meet in an L and the copings in one straight edge, with nothing overlapping.
- **Layout:** an open plaza in the middle, with skylights and lamp posts, and cover round it: the plant yard (north-west), vents, water tanks and the pump shelter (north-east), comms cabinets, the maintenance shed with big lockers `6L01` and `6L02` and a workbench to hide under (south-west), the parked crane, the roof garden with its pergola, two picnic tables to hide under (each with a bench along both sides, ends open) and two park benches (south), and four rows of sloped solar panels on legs (south-east).
- **Cameras and passes:** three cameras (`tower-cam-R-*`) on the jail monitors, and two exit pass spots, in the pump shelter and the shed.
- **Look:** the map's `sky` field says it is outdoors from the roof up. There, and only there, the client (`packages/client/src/outdoors.ts`) draws a sky, a city round the tower with its street a step (0.3 m) below the ground floor, the tower's own outside (`towerFacade`: warm stone over a darker base, a line at every floor, narrow corner columns, a cornice under the parapet, and every outside window where `outerWindows` puts it, with a frame, a middle post, a stone sill and glass that is paler at the top, the glass entrance among them; about 8,700 triangles, drawn only from the roof up), a light haze in place of the indoor fog, and sun shadows from rooftop objects. Indoors nothing changes.
- **City:** about 250 buildings, each faced with one of five canvas-drawn facade styles (`city-facades.ts`: office glass, punched windows, ribbon windows, flats with balconies, brick), so windows cost no geometry. The buildings nearest the tower stay below its roof (6–18 m), so the roof looks out over them to the taller ones further off. Buildings within 150 m of the tower also get shop fronts at street level, roof ledges, parapets, balcony slabs, plant boxes, stair huts, water tanks and antennas; further out only setbacks, plant rooms and masts on the tallest. Near the tower the pavements have rows of trees with benches between some, the open squares round the tower more trees and benches, and cars are parked along both kerbs of the roads, clear of the crossings and the tower's paving. Everything plain is one merged mesh, each facade style one mesh, and the tanks, antennas, trees, benches and cars one instanced mesh each: 15 outdoor meshes, about 55,500 triangles (was 3 meshes, 20,500). Round the tower, out to the first roads (`grounds` and `surroundings` in `outdoors.ts`): striped lawn with paths to all three exits; outside the main entrance a stone step under a canopy with downlights, planters, a paved apron, a path to the road with an "OFFICE BUILDING" stone beside it, bollards and a taxi drop-off; a two-tier fountain west of the main path with benches round it; a bus shelter on the east side. The roads round the tower have zebra crossings, stop lines, dashed middles, edge lines and drains, traffic lights on every corner of their crossings (red one way, green the other), streetlamps, 30 limit signs, a taxi rank sign and street names on the square's corners (Tower Street, Station Road, Market Street, Bridge Street). Every sign face is on one painted sheet, so they are one mesh. Lamps, traffic lights, the canopy and the falling water keep their own colors instead of the baked daylight. Lawn and markings are flat and part of the plain mesh; the rest is drawn for real with the street furniture. No lights or shadows reach the city. `tests/city.test.ts` checks that no two upward faces overlap at one height (which would flicker), that detail stays near, that cars stand on roads and trees and benches on pavements, never in a building, that trees keep out of the fountain, the drop-off and the bus stop and parked cars off the zebra crossings, that the lawn leaves every path open, that everything round the tower stands on the ground clear of it, that from outside each window's glass is the nearest thing in front of it (nothing on the walls covers one), and the triangle budget.
- **Outside windows:** each is set 30 cm into the 0.6 m outer wall (`windows.ts`): an opening 2.1 m wide from 1.1 to 2.6 m above the floor, lined with plaster, with a stone sill a little proud of the wall and a dark frame with a post down the middle round the pane at the back. The outer half of the wall is one tall block per side and stays whole, so the tower looks the same from outside; the inner half is one band per storey (so it is shown and hidden with its storey), cut round that storey's windows, and the room's wall finish is cut round them too. The main entrance is the exception: the reception's whole south wall on floor 1 is glass, floor to ceiling, behind dark posts and a bar across, with a pair of glass doors in the middle (long steel pull handles on the room side, narrow lights either side, glass above) and the EXIT sign on the head over them. The doors are only drawn: the south exit is a place to reach, as before, and outside is only the view. The west and east exits keep their push-bar doors. `outerWindows` is the one list of where the windows are, used for the wall, the finish and the glass. `tests/tower-windows.test.ts` checks that every pane sits at the back of a clear opening with the wall whole behind it, that the walls are solid everywhere else, and that nothing else (decor, finishes, signs, pictures) is in or over an opening.
- **Views out of the windows:** below the roof the city is not drawn. Instead it is drawn into a cube map (1024 px a face, about 33 MB with mipmaps) from the middle of the tower at the eye height of the floor the camera is on, and the outside window panes show it along the line of sight, corrected for where the cube was drawn from: a small shader (`windowMaterial` in `outdoors.ts`) follows the line of sight out to where it meets the pavement or the first row of buildings (26 m from the tower's walls) and reads the cube in the direction of that point (a box-projected cube map). Without it, a player at the glass looking down saw what lies below the middle of the tower. That is right for the pavement and the building fronts but would stretch anything standing between them along the ground, so the trees, benches, cars and other street furniture there (`beforeTheBuildings`) are left out of the cube and drawn for real (anything past that line, such as the traffic lights on the far side of the crossings, is in the cube with the road under it, or it would slide along the road as the player walks), as one merged mesh with the roof's daylight baked into its colors (so a blackout indoors does not darken it). A window's pane sits in front of the solid outer half of the wall, so the panes are drawn twice more after everything solid: one pass marks the stencil where a pane is the nearest thing on screen, the next sets the depth to the far plane in just those pixels, and the street furniture drawn after that shows there and nowhere else. The renderer is created with `stencil: true` for this. Street furniture also keeps 9 m from the tower's walls, and the four blocks round the tower are paved as one square. So floor 1 looks out across the street and floor 5 over the lower roofs. Each face is drawn with 4× multisampling into a flat picture and copied onto the cube, since a cube target cannot be multisampled. The cube is drawn again only when the camera moves to another floor: one slower frame, about 50 ms with software rendering. The view turns as the player looks round and shifts properly for the pavement, the street furniture and the buildings across the street; things further off shift a little less than they should. Indoors it adds three draw calls per stretch of panes (the glass and its two opening passes) and one for the street furniture, about 4,500 triangles. Panes are found by their ids, `f<floor>-window-<room>-<side><n>`.

## The menu picture

The menu's map screen shows a picture of each map: `packages/client/public/menu-tower.jpg` is the Office Building from above its south-east corner, and `menu-test.jpg` is the Test Map from the same angle, with its roof off and its near walls cut down so that the rooms show. **Floor Plan** at the top of that screen shows the chosen map's floors one at a time instead (`TOWER_FLOOR_PLANS` and `OFFICE_FLOOR_PLANS`, drawn by `plans.ts` like the boards in the elevator lobbies). They are made from the maps' own rooms, doors, big lockers, cameras and exits; only the rooftop's areas (`ROOF_PLAN_ROOMS` in `rooftop.ts`) and the Test Map's stairs and open desks (at the end of `office-map.ts`) are listed by hand. Run `pnpm menu-picture` after changing how either looks. The script starts its own Vite server on port 5198, draws `packages/client/menu-picture.html` (the cameras are in `src/menu-picture.ts`) at 1600 by 1200 and saves both as JPEGs. The page draws every storey (`createYard`'s `everything`): from that high above the roof, the game would otherwise hide the roof's things as another floor's. The `?fixture` preview still draws its map.

## Opening each map

Fill in a player name, press **Create Private Room** or **Practice**, and choose the map ([map-menu.tsx](../packages/client/src/map-menu.tsx)). A match gathers in the [lobby](LOBBY.md) first, where guests join with the room code; practice opens at once, for one player. The tower takes a few seconds to build in the browser; a loading screen with the map's name and a moving bar covers the room until its first frame is drawn, then fades out (`main.tsx`). The bar is a CSS transform, so it keeps moving while the build holds up the page.

| Button | Map | Room type |
| --- | --- | --- |
| Create Private Room | Office Building (chosen first) | `tower-hunt` |
| Create Private Room | Test Map | `office-hunt` |
| Practice | Office Building (chosen first) | `tower-practice` |
| Practice | Test Map | `practice` |

`/?fixture-map` also offers the small Hunt Fixture (`hunt`), for the browser tests. To add a map, give it a picture and a line in `MAPS` in `map-menu.tsx`.

## Changing a room's name

Edit the text in [names.ts](../packages/shared/src/tower/names.ts). Signs, doors, lockers, desks and the floor plans all take their names from there. Change only the text on the right, never the ID on the left. Names capitalise every word except `and`, such as `Locker Room 1A` and `HR and Payroll`; a test checks this.

Each room's name hangs beside every way in from a corridor, at eye height, on the wall or the glass, with at least 15 cm (`SIGN_MARGIN` in [build.ts](../packages/shared/src/tower/build.ts)) clear between its board and the door frame, a window post or the end of the wall. Where there is no such room on either side, it goes over the doorway.

## Your own pictures

Put an image in [packages/client/src/pictures](../packages/client/src/pictures), named after the picture's ID, such as `f1-reception-west.jpg`. It replaces the placeholder. The frame takes the image's shape, so nothing is stretched. Delete the file to go back to the placeholder.

[pictures.ts](../packages/shared/src/tower/pictures.ts) lists every picture's ID, wall, position, largest size and placeholder, one line each. Add or remove a line to add or remove a picture.

## Changing a floor's look

[tower/floors.ts](../packages/shared/src/tower/floors.ts) chooses a material for each kind of room, and for single rooms that differ. To replace a material's pattern with your own seamless image, put it in [packages/client/src/floor-textures](../packages/client/src/floor-textures), named after the material, such as `corridor-tile.jpg`. The built-in patterns and the size of one copy in metres are in [client floors.ts](../packages/client/src/floors.ts).

Coverings are only drawn. Players walk on the flat slab beneath.

## Changing walls and ceilings

[finishes.ts](../packages/shared/src/tower/finishes.ts) chooses the wall and ceiling material for each kind of room, with separate lines for a floor or a single room that differs. Each side of a wall gets the finish of the room it faces.

To use your own image, name it after the material and put it in [wall-textures](../packages/client/src/wall-textures) or [ceiling-textures](../packages/client/src/ceiling-textures). A wall image shows the whole wall from floor to ceiling and repeats along it. The built-in patterns are in [walls.ts](../packages/client/src/walls.ts) and [ceilings.ts](../packages/client/src/ceilings.ts).

## Floor plans and the elevator lobby

The elevators' landing wall, on every level including the rooftop, is dark polished stone (`lift-stone`) with a brushed steel frame round each door (`dressLifts` in [core.ts](../packages/shared/src/tower/core.ts)). Inside, each car has brushed steel side walls, a wood dado with a handrail and a mirror on the back wall, and a granite floor ([elevator-models.ts](../packages/client/src/elevator-models.ts)).

On every floor (not the rooftop), the floor's number and name, such as `5  Creative Floor`, hangs over the middle of the two elevators, above their displays. The wall beside the elevators, the lobby's east wall, has that floor's plan, with nothing else on it: no painting, no extinguisher, no sign.

The plan is made from the floor itself ([floor-plan.ts](../packages/shared/src/tower/floor-plan.ts) collects it, [plans.ts](../packages/client/src/plans.ts) draws it), so it changes on its own whenever a room, a name, a doorway, a tall locker, a camera or an exit changes. It shows every room by kind and name, the stairs and elevators, doors and open ways in, big lockers, cameras, the exits on floor 1 and where you are, with a key and a north arrow. Posters, furniture and small lockers are left off. Where the board hangs and how big it is are set once, in `PLAN_BOARD`.

Every flight starts with one flat tread beside the spine's end, level with the floor or the half landing it leaves, and its tenth riser comes up onto the half landing or the next floor; the steps are 20 cm thick, so the smooth underside below them stays clear. The last riser up to a floor is the edge of that floor's slab, so a thin face in the steps' stone covers it. The stairs are a dark warm stone, well apart from the grey stairwell walls, with a pale strip along the front of every tread, near-black skirting round each half landing that carries on up beside every flight in one straight sloping band (an `upright` slope), on the outer wall and on both sides of the spine between the flights, and round the spine's ends and the rooftop's top-of-stairs wall; inside a stairwell every skirting board is near black, and the floor-level skirting stops where the floor does, so none floats over the stairs (`fitStairSkirting`), and the same stone (`stair-stone`) on the floor inside each stairwell's way in, on the flat tread at the foot of every flight and on every half landing.

Every staircase has three kinds of floor sign on every floor:

- **Inside, beside the way out:** a `FLOOR 1` to `FLOOR 5` sign, centred on the solid wall it hangs on.
- **In the corridor, left of the stairwell's doorway:** a large `1` to `5`, centred on that stretch of wall.
- **On the half landing below floors 2 to 5:** a large plain grey number painted on the far wall, with no background, border or board, facing anyone climbing to that floor.

The places are found from the walls on each floor. Each kind's words, font, colours, size, height and position along its wall are set once, in `STAIR_SIGNS` in [core.ts](../packages/shared/src/tower/core.ts). A sign counts with every floor it spans, from its bottom edge to its top, so a half-landing number shows from the floor below and the floor above.

The undersides of the stairs are smooth slopes in `ceiling-plaster`. They are drawn just below the steps and block nothing: the steps themselves are unchanged boxes.

Beams, ducts, pipes, mouldings and light frames come from the kind of room, in `dressFloor` in [core.ts](../packages/shared/src/tower/core.ts). They are only drawn.

## Lockers

Every locker room has at least 100 small lockers, five high, and no big ones. Big lockers, the ones players can hide in, stand in other rooms. The six colors and two door designs are in [Lockers](LOCKERS.md#how-they-look).

| | ID used by the game | Shown on the door |
| --- | --- | --- |
| Small locker 7 in locker room 1A | `1A07` | `07` |
| Small locker 7 in locker room 1B | `1B07` | `07` |
| Small locker 100 in locker room 1A | `1A100` | `100` |
| Big locker 7 on floor 1 | `1L07` | `07` |
| Big locker 1 on the rooftop | `6L01` | `01` |

Use the ID in code. The number on the door repeats from room to room.

## Files

All in [packages/shared/src/tower](../packages/shared/src/tower).

| File | What it holds |
| --- | --- |
| `names.ts` | Every room and floor name |
| `floor-plan.ts` | Each floor's plan board beside the elevators |
| `floor-1.ts` to `floor-5.ts` | Each floor's plan, furniture, cameras and monitors |
| `rooftop.ts` | The rooftop: its houses, parapet, everything on the deck, cameras and pass spots |
| `furniture.ts` | The furniture kit, used by every floor, and the size of toilet cubicles |
| `pictures.ts` | Where posters and paintings hang |
| `floors.ts` | Which floor material each room gets |
| `finishes.ts` | Which wall and ceiling materials each room gets |
| `build.ts` | Sizes, and walls, doors and windows made from a plan |
| `core.ts` | Slabs, roof deck, outer walls, stairs and elevators, from floor 1 up to the rooftop |
| `windows.ts` | The outside windows: where they are, the outer walls cut round them, and their glass, frame, sill and lining |
| `index.ts` | The finished map, with its spawns, passes and exits |

Plans use metres from the north-west corner: `[x0, z0, x1, z1]`. `doors` lists the sides with a door to the corridor (`n`, `s`, `e`, `w`) and the IDs of neighbouring rooms with a connecting door. Anywhere no room covers is corridor. Desks and lockers can only face north or south.

`solids` are drawn and collided with. `decor` (ceiling lamps, screens, boxes on shelves), `signs`, `pictures`, `floors`, `walls`, `ceilings` and `slopes` (stair undersides, and tilted panels such as the solar panels when a slope has a `color`) are only drawn, so nothing a player could walk into or hide behind may go there.

## Match places

Both teams start inside the jail in the middle of floor 1. The jail has a double door on each side. Jailed hiders can't leave through any of them, open or shut. The exits are west, east and south on floor 1. The passes are spread over all five floors and the rooftop. Floor 4's security monitoring room has a second CCTV monitor, which shows the same cameras as the one on floor 1.

## Verification

`tests/tower-map.test.ts` checks every finished floor: walls up to the ceiling, no overlaps, every door's full swing clear, every room reachable on foot, every desk and tall locker usable, all three stairs walked from floor 1 to the rooftop and back, both elevators ridden to every floor and R and walked out onto the deck, clear camera views, and a sealed building. It also checks that cubicle doors shut from every spot a step inside, that locker rooms have at least 100 small lockers and no big ones, that every locker ID in the building is unique, that every staircase shows its floor number inside, in the corridor and on the half landing, centred on its wall, that floor, wall and ceiling finishes leave no gap or overlap and never cover a window, that beams and hanging signs are out of a jumping player's way, that fire extinguishers are flat against a solid wall, that nothing floats (every object touches something that leads back to a wall, floor or ceiling, and every sign lies on a board), that smooth slopes hide the undersides of the stairs, and that pictures hang on solid wall clear of everything else. `tests/tower-decor.test.ts` checks that every material and placeholder exists and that images keep their shape. `tests/tower-rooftop.test.ts` checks the rooftop: a visible barrier at least 1.1 m tall along every edge, nothing climbable near the edge, players running into every edge staying on the roof, every hiding area, pass spot, stair house and the lobby reachable, a run right round the roof and into every yard, the shed's lockers and the tables usable for hiding, the cameras, the signs and the lights. `tests/tower-room.test.ts` plays the start of a real match, and uses a cubicle, a locker and every camera in a real room; on the rooftop, three players see both elevators ride up to R on their own and one hide in a shed locker. The browser suite opens both maps.

After changing the plan in `docs/office-tower/floor-plans.mjs`, run `pnpm build` and then `node docs/office-tower/build-plan.mjs`. It checks the plan and redraws `plan.html`.
