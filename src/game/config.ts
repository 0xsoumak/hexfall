// Every tunable number lives here. Units are metres.
export const TILE_SIZE = 1 // hex centre to corner
export const TILE_HEIGHT = 0.3
export const TILE_GAP = 0.06 // visual gap between neighbours
export const FLOOR_RADIUS = 8 // rings of tiles around the centre of the top floor
export const FLOOR_GROWTH = 1 // extra rings on each floor below, to catch players who run off the edge
export const FLOOR_COUNT = 4
export const FLOOR_SPACING = 12 // vertical distance between floors; keep it above the camera height (9) plus a jump

export const TICK = 1 / 60 // seconds per simulation step

export const MOVE_SPEED = 6
export const MOVE_RESPONSE = 15 // higher = snappier starts and stops
export const GRAVITY = 25
export const JUMP_SPEED = 9 // peak height = JUMP_SPEED² / (2 * GRAVITY)
export const COYOTE_TIME = 0.1 // seconds you can still jump after leaving the ground
export const JUMP_BUFFER = 0.1 // seconds an early jump press is remembered

export const PLAYER_RADIUS = 0.4
export const PLAYER_HEIGHT = 1.4
export const SPAWN_HEIGHT = 3
export const KILL_Y = -(FLOOR_COUNT - 1) * FLOOR_SPACING - 10 // below this you are out

// A tile wears down while someone stands on it, and never recovers.
// These are seconds of standing, at the speed the round starts with.
export const TILE_STAGE = 2 // how long each colour lasts
export const TILE_YELLOW_AT = TILE_STAGE
export const TILE_RED_AT = TILE_STAGE * 2
export const TILE_FALL_AT = TILE_STAGE * 3
export const LANDING_WEAR = 0.2 // extra wear from each landing, so hopping isn't free
export const WEAR_DOUBLES_EVERY = 30 // seconds; higher = longer, calmer rounds
export const TILE_FALL_TIME = 0.8 // seconds a dropped tile stays visible

// Ground slam: smash down in mid-air to wear the tile you hit and the 6 around it.
export const SLAMS_PER_ROUND = 3
export const SLAM_SPEED = 22
export const SLAM_WEAR = TILE_STAGE // one full stage: normal, yellow, red, gone

// Ghosts: players who are out can click tiles to wear them down.
export const HAUNT_WEAR = TILE_STAGE / 2
export const HAUNT_COOLDOWN = 3 // seconds

// Scoring
export const POINTS_PER_SECOND = 10
export const OUTLAST_POINTS = 50 // for each player who goes out before you
export const WIN_POINTS = 200
export const STAR_POINTS = 100

// Stars: one at a time on every floor that has players. First to touch it wins it.
export const STAR_INTERVAL = 7 // average seconds from one being taken to the next
export const STAR_DROP_TIME = 1 // seconds it takes to fall into place
export const STAR_REACH = 1.1
export const STAR_SLAM_CHANCE = 0.35 // how many also give back a slam
