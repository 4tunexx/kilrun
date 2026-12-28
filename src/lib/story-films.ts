/**
 * The story films: the opening one every new player sees, and five Story Book chapters,
 * one for every five in-game levels. Same tone as story.ts: cold, bureaucratic, quietly horrifying.
 * Each film is a list of shots that add up to a minute; `story/story-film.ts` draws them.
 */
export const FILM_SECONDS = 60;
/** Seconds into a shot before its big words land. */
export const SLAM_AT = 2.6;

export type Vec3 = [number, number, number];
export type StorySet = 'chip' | 'home' | 'office' | 'page' | 'vault' | 'box' | 'hunt' | 'hospital' | 'graveyard' | 'lab';
export type StoryRole = 'runner' | 'clerk' | 'mother' | 'viewer' | 'baron' | 'lady' | 'trapper' | 'husk' | 'giant' | 'guard';

export interface StoryActor {
  role: StoryRole;
  /** Animation clip, by its exact name in the character pack. */
  clip: string;
  at: Vec3;
  /** Walks here during the shot, facing the way it goes. */
  to?: Vec3;
  /** Radians; 0 looks towards +z. */
  turn?: number;
  /** Playback speed; 0 holds the pose at `from` seconds. */
  speed?: number;
  from?: number;
  height?: number;
}

export interface StoryShot {
  set: StorySet;
  seconds: number;
  /** The camera travels eye[0] to eye[1] while looking from look[0] to look[1]. */
  eye: [Vec3, Vec3];
  look: [Vec3, Vec3];
  fov?: number;
  cast?: StoryActor[];
  text: string;
  /** Words slammed across the picture. */
  slam?: string;
  sound?: string;
}

export interface StoryFilmDef {
  id: string;
  /** In-game level that opens it; 0 = everybody. */
  level: number;
  title: string;
  /** File reference on the title card. */
  ref: string;
  color: number;
  emblem: { name: string; icon: 'chip' | 'page' | 'eye' | 'lever' | 'mask' | 'door' };
  shots: StoryShot[];
}

export const OPENING_FILM: StoryFilmDef = {
  id: 'opening',
  level: 0,
  title: 'Intake',
  ref: 'Ministry of Continuity — Intake Record',
  color: 0x0e7490,
  emblem: { name: 'The Prisma', icon: 'chip' },
  shots: [
    { set: 'chip', seconds: 9, eye: [[0, 1.6, 3.4], [0.5, 0.9, 1.9]], look: [[0, 0, 0], [0, 0, 0]], sound: 'ui_transition',
      text: 'Every citizen is offered a Prisma at birth: a small chip behind the ear that remembers everything you are.' },
    { set: 'home', seconds: 9, eye: [[2.6, 1.9, 4.2], [1.6, 1.5, 2.6]], look: [[0, 1, -0.6], [0.1, 1.2, -0.8]], sound: 'chat_message',
      cast: [{ role: 'mother', clip: 'Idle', at: [0.9, 0, -0.9], turn: -0.5 }],
      text: 'When you die, the Ministry of Continuity calls your family. It is a courtesy call.' },
    { set: 'office', seconds: 8, eye: [[-1.6, 1.7, 3.4], [-0.6, 1.5, 2.2]], look: [[0, 1.1, -1], [0, 1.3, -1.2]], sound: 'button_press',
      cast: [{ role: 'clerk', clip: 'Idle', at: [0, 0, -1.3], turn: 0 }],
      text: 'They are asked, gently, to donate your Prisma "to the Programme". Most say yes. No one reads the second page.' },
    { set: 'vault', seconds: 10, eye: [[0, 1.4, 7], [0, 1.5, 1.2]], look: [[0, 1.3, -4], [0, 1.45, -3]], sound: 'prop_zap',
      text: 'Your Prisma is not buried. It is installed into a server rack, in a facility that is on no map. And it wakes up.' },
    { set: 'hunt', seconds: 9, eye: [[2.6, 0.9, 5.6], [1.6, 1.6, 4.4]], look: [[0, 0.7, 0], [0, 1.3, 0.4]], sound: 'respawn',
      cast: [{ role: 'runner', clip: 'Kneel Rise', at: [0, 0, 0], turn: 0.3, speed: 0.36 }],
      text: 'You wake up. There is a corridor. A voice calls it Trial One.' },
    { set: 'box', seconds: 8, eye: [[2.4, 1.9, 4.6], [1.2, 1.8, 3.4]], look: [[0, 1.6, -3], [0, 1.7, -4]], sound: 'purchase',
      cast: [
        { role: 'baron', clip: 'Idle', at: [-1.2, 0, 0.6], turn: 3.3 },
        { role: 'lady', clip: 'Idle', at: [0.2, 0, 0.5], turn: 3, from: 1.6 },
        { role: 'viewer', clip: 'Idle', at: [1.7, 0, 0.7], turn: 2.9, from: 3 },
      ],
      text: 'Somewhere above you, people in quiet rooms are placing bets.' },
    { set: 'hunt', seconds: 7, eye: [[5, 0.9, 12], [4.6, 1, 23]], look: [[3.6, 1.1, 5], [3.6, 1.1, 16]], slam: 'Run.', sound: 'match_start',
      cast: [{ role: 'runner', clip: 'Sprint', at: [3.6, 0, 3], to: [3.6, 0, 18] }],
      text: 'This is Kilrun.' },
  ],
};

export const STORY_CHAPTERS: StoryFilmDef[] = [
  {
    id: 'second-page',
    level: 5,
    title: 'The Second Page',
    ref: 'Continuity Office — Script 4',
    color: 0xb45309,
    emblem: { name: 'The Second Page', icon: 'page' },
    shots: [
      { set: 'office', seconds: 9, eye: [[3, 2.2, 4], [1.6, 1.7, 2.6]], look: [[0, 1, -1], [0, 1.2, -1.2]], sound: 'button_press',
        cast: [{ role: 'clerk', clip: 'Idle', at: [0, 0, -1.3], turn: 0.2 }],
        text: 'The Continuity Office opens at six. By seven, the clerk has made eleven calls. Script 4 takes ninety seconds.' },
      { set: 'home', seconds: 9, eye: [[-2.4, 1.7, 3], [-1.2, 1.5, 1.6]], look: [[0.4, 1.1, -0.8], [0.7, 1.35, -0.9]], sound: 'chat_message',
        cast: [{ role: 'mother', clip: 'Idle', at: [0.9, 0, -0.9], turn: -0.9 }],
        text: '"We are very sorry for your loss. There is nothing you need to do. Only sign."' },
      { set: 'page', seconds: 9, eye: [[0.7, 1.7, 3.2], [0.25, 1.35, 1.7]], look: [[0, 1.3, 0], [0.15, 1.2, 0]], sound: 'ui_transition',
        text: 'Page one says donation. Page two says installation. Page two is printed in grey.' },
      { set: 'hospital', seconds: 9, eye: [[7, 4.2, -9], [3, 2, -11]], look: [[0, 1, -17], [0, 1.2, -16]], sound: 'trap_small',
        cast: [
          { role: 'guard', clip: 'Idle', at: [-1.6, 0, -16], turn: 0.6 },
          { role: 'runner', clip: 'Death_1_(idle)', at: [0.4, 0, -16], turn: 1.2, speed: 0, from: 4.5 },
          { role: 'guard', clip: 'Idle', at: [2, 0, -17], turn: -0.4, from: 2 },
        ],
        text: 'The donors arrive at night. The procedure takes four minutes. What remains is returned to the family, with a certificate.' },
      { set: 'vault', seconds: 8, eye: [[-0.7, 1.9, 4], [0.5, 1.7, -0.4]], look: [[0, 1.3, -6], [0, 1.45, -3]], sound: 'prop_zap',
        text: 'The certificate is accurate. Their son really is helping. It does not say how.' },
      { set: 'office', seconds: 8, eye: [[-0.9, 2.4, 0.9], [-0.4, 2, 0.4]], look: [[0.1, 0.9, -0.5], [0.1, 0.9, -0.5]], sound: 'ui_click',
        cast: [{ role: 'clerk', clip: 'Idle', at: [0, 0, -1.3], turn: 0 }],
        text: 'At the end of the shift the clerk takes the next form from the pile. And reads the name twice.' },
      { set: 'office', seconds: 8, eye: [[1.2, 1.5, 1.7], [0.45, 1.6, 0.2]], look: [[0, 1.35, -1.3], [0, 1.5, -1.3]], slam: 'It is their own.', sound: 'boss_land',
        cast: [{ role: 'clerk', clip: 'Damage_head', at: [0, 0, -1.3], turn: 0.3, speed: 0.12 }],
        text: 'Dated tomorrow.' },
    ],
  },
  {
    id: 'quiet-rooms',
    level: 10,
    title: 'Quiet Rooms',
    ref: 'Subscriber Portal — Private',
    color: 0x9d174d,
    emblem: { name: 'The Viewer’s Eye', icon: 'eye' },
    shots: [
      { set: 'box', seconds: 9, eye: [[-3.6, 2.6, 5.2], [-1.6, 2, 4]], look: [[0, 1.5, -2], [0, 1.6, -3]], sound: 'purchase',
        cast: [
          { role: 'baron', clip: 'Idle', at: [-1.2, 0, 0.6], turn: 3.3 },
          { role: 'lady', clip: 'Idle', at: [0.3, 0, 0.5], turn: 3, from: 1.6 },
          { role: 'viewer', clip: 'Idle', at: [1.8, 0, 0.7], turn: 2.9, from: 3 },
        ],
        text: 'The rooms have no numbers and the carpet swallows your steps. Nobody here asks what the others paid.' },
      { set: 'hunt', seconds: 8, eye: [[-5, 3, 20], [-5, 2.4, 32]], look: [[0, 1, 14], [0, 1, 28]], sound: 'match_start',
        cast: [
          { role: 'runner', clip: 'Run', at: [1, 0, 12], to: [1, 0, 27] },
          { role: 'husk', clip: 'Run', at: [-1.4, 0, 9], to: [-1.4, 0, 23], from: 0.3 },
        ],
        text: 'On the screen, eight strangers run for their lives. The odds move with every step.' },
      { set: 'box', seconds: 9, eye: [[0.2, 1.9, 3.4], [0, 2, 1.6]], look: [[0, 1.9, -5], [0, 1.95, -5]], sound: 'button_press',
        cast: [{ role: 'baron', clip: 'Idle', at: [-1.5, 0, 0.4], turn: 3.2 }],
        text: 'You can bet on who finishes. The money is in who falls, and where.' },
      { set: 'hunt', seconds: 8, eye: [[4, 0.8, 37], [3, 1.2, 38.5]], look: [[0, 1, 34], [0, 0.6, 36]], sound: 'trap_cut',
        cast: [{ role: 'husk', clip: 'Death_2_(fight)', at: [0, 0, 35], turn: 0.4, speed: 0.38 }],
        text: 'Somebody in the next room applauds. Politely. As one does at a recital.' },
      { set: 'box', seconds: 9, eye: [[1.6, 1.7, -1.4], [0.9, 1.65, -0.8]], look: [[0.2, 1.4, 0.6], [0.3, 1.45, 0.6]], sound: 'ui_hover',
        cast: [
          { role: 'baron', clip: 'Idle', at: [-1.2, 0, 0.8], turn: 3 },
          { role: 'lady', clip: 'Idle', at: [0.3, 0, 0.6], turn: 2.8 },
        ],
        text: 'The lady in the third seat does not applaud. She has seen that way of running before.' },
      { set: 'hunt', seconds: 9, eye: [[0.9, 1.5, 46], [0.5, 1.5, 56]], look: [[0, 1.3, 43], [0, 1.3, 53]], sound: 'streak_first_blood',
        cast: [{ role: 'runner', clip: 'Jog', at: [0, 0, 42.6], to: [0, 0, 52.4] }],
        text: 'The left shoulder low. The head turning, always, to see if someone smaller is keeping up.' },
      { set: 'box', seconds: 8, eye: [[0.9, 1.7, -0.4], [0.55, 1.6, -0.15]], look: [[0.3, 1.45, 0.6], [0.3, 1.5, 0.6]], slam: 'She signed the form.', sound: 'boss_land',
        cast: [{ role: 'lady', clip: 'Idle', at: [0.3, 0, 0.6], turn: 2.75, from: 2 }],
        text: 'She bets everything she has that her brother lives.' },
    ],
  },
  {
    id: 'controls',
    level: 15,
    title: 'The Controls',
    ref: 'Broadcast Class A — Trapper’s Offer',
    color: 0x991b1b,
    emblem: { name: 'The Trapper’s Lever', icon: 'lever' },
    shots: [
      { set: 'vault', seconds: 9, eye: [[2, 2.2, 5], [0.8, 1.7, 2.4]], look: [[0, 1.2, -3], [0, 1.4, -1]], sound: 'prop_zap',
        cast: [
          { role: 'trapper', clip: 'Idle', at: [0.6, 0, -0.8], turn: 0.2 },
          { role: 'clerk', clip: 'Idle', at: [-0.9, 0, -0.2], turn: 1.3 },
        ],
        text: 'They wake one of you early. There is no corridor this time. There is a clerk, and an offer.' },
      { set: 'office', seconds: 8, eye: [[-1.4, 1.6, -2.2], [-0.9, 1.6, -1.9]], look: [[0.2, 1.3, 1], [0.2, 1.35, 1]], sound: 'button_press',
        cast: [
          { role: 'trapper', clip: 'Idle', at: [0.3, 0, 1], turn: 3.3 },
          { role: 'clerk', clip: 'Idle', at: [0.1, 0, -1.3], turn: 0 },
        ],
        text: '"The Viewers require a second pair of hands. In return: more time." It is not called a choice.' },
      { set: 'hunt', seconds: 9, eye: [[-9.4, 2.2, 40], [-9.6, 1.9, 45]], look: [[-11.6, 1, 49], [-11.6, 1.2, 54]], sound: 'trap_trigger',
        cast: [{ role: 'trapper', clip: 'Walk', at: [-11.8, 0, 44], to: [-11.8, 0, 50.5] }],
        text: 'Behind the glass there is a walkway, and on it the controls. Blades. Crushers. Floors that open.' },
      { set: 'hunt', seconds: 8, eye: [[4.4, 2.2, 47], [3.8, 1.8, 48.6]], look: [[0, 1, 54], [0, 0.7, 54.6]], sound: 'trap_crush',
        cast: [
          { role: 'runner', clip: 'Sprint', at: [1.8, 0, 51.4], to: [1.8, 0, 56] },
          { role: 'husk', clip: 'Death_1_(fight)', at: [-1, 0, 55], turn: 0.3, speed: 0.28 },
        ],
        text: 'The first one is the hardest. The Programme keeps a chart of how quickly it gets easier.' },
      { set: 'hunt', seconds: 9, eye: [[-9.2, 1.6, 60.4], [-10, 1.6, 59.4]], look: [[-11.8, 1.4, 58], [-11.8, 1.45, 58]], sound: 'ui_hover',
        cast: [{ role: 'trapper', clip: 'Idle', at: [-11.8, 0, 58], turn: 1.3 }],
        text: 'Then, on the ninth night, a runner stops below the glass and looks up. And says a name. The Trapper’s name.' },
      { set: 'hunt', seconds: 9, eye: [[6, 3.4, 113], [4.4, 1.8, 111]], look: [[0, 1, 105], [0, 0.9, 108]], sound: 'finish_line',
        cast: [{ role: 'runner', clip: 'Sprint', at: [0, 0, 100.5], to: [0, 0, 106.6] }],
        text: 'No blade falls. The runner reaches the platform. The runner reaches the button.' },
      { set: 'hunt', seconds: 8, eye: [[1.8, 1.2, 112.4], [1, 1.4, 110.8]], look: [[0, 1.1, 107], [0, 1.4, 107.4]], slam: 'Sixty seconds.', sound: 'boss_land',
        cast: [{ role: 'runner', clip: 'Fighting_stance', at: [0, 0, 107.4], turn: 0.3 }],
        text: 'For one minute, the prey may bite back. The Viewers call this part the Hunt.' },
    ],
  },
  {
    id: 'culling',
    level: 20,
    title: 'The Culling',
    ref: 'Broadcast Class B — Squad Record',
    color: 0x3f6212,
    emblem: { name: 'The Hollow Mask', icon: 'mask' },
    shots: [
      { set: 'graveyard', seconds: 9, eye: [[9, 5, -4], [5, 3, -7]], look: [[0, 1, -16], [0, 1.2, -15]], sound: 'monster_footstep',
        cast: [
          { role: 'runner', clip: 'Fighting_stance', at: [-1.6, 0, -15.4], turn: 0.4 },
          { role: 'guard', clip: 'Fighting_stance', at: [0.2, 0, -16.2], turn: 0, from: 0.7 },
          { role: 'viewer', clip: 'Fighting_stance', at: [1.9, 0, -15.2], turn: -0.4, from: 1.3 },
        ],
        text: 'They are put in the yard in squads. They are told it is defence. They are not told against what.' },
      { set: 'graveyard', seconds: 8, eye: [[-9, 1.3, 11.5], [-9.4, 1.2, 9]], look: [[-10, 1.1, 20], [-10, 1.1, 16]], sound: 'monster_hit',
        cast: [
          { role: 'husk', clip: 'Walk', at: [-12, 0, 21], to: [-11.6, 0, 15] },
          { role: 'husk', clip: 'Walk', at: [-9.8, 0, 23], to: [-9.9, 0, 17], from: 0.4 },
          { role: 'husk', clip: 'Walk', at: [-7.6, 0, 22], to: [-8, 0, 16], from: 0.8 },
        ],
        text: 'The constructs come at dusk. They walk the way people walk when they have forgotten where they were going.' },
      { set: 'graveyard', seconds: 8, eye: [[-3.4, 1.4, -9], [-3, 1.3, -10]], look: [[0, 1, -12], [0, 1, -12.4]], sound: 'hand_punch_heavy',
        cast: [
          { role: 'runner', clip: 'Attack_heavy_hand_(right)', at: [0, 0, -13.4], turn: 0 },
          { role: 'husk', clip: 'Damage_head', at: [0, 0, -12.2], turn: 3.14 },
        ],
        text: 'Wave four. Wave nine. In the quiet rooms, money changes hands on the number where you break.' },
      { set: 'lab', seconds: 9, eye: [[3, 1.7, -8], [1.7, 1.5, -10]], look: [[0, 0.8, -13], [0, 0.6, -13]], sound: 'monster_death',
        cast: [
          { role: 'husk', clip: 'Death_1_(idle)', at: [0.3, 0, -12.6], turn: 1.4, speed: 0, from: 4.5 },
          { role: 'runner', clip: 'Crouch', at: [-0.5, 0, -13.6], turn: 0.5 },
        ],
        text: 'One of them does not get up quickly. Behind its ear there is a small scar. You have the same one.' },
      { set: 'vault', seconds: 9, eye: [[0, 3.2, 5], [0, 2.2, 1]], look: [[0, 1, -8], [0, 1.1, -5]], sound: 'prop_zap',
        cast: [
          { role: 'husk', clip: 'Idle', at: [-0.9, 0, -4], turn: 0.2 },
          { role: 'husk', clip: 'Idle', at: [0.9, 0, -5], turn: -0.2, from: 2 },
          { role: 'husk', clip: 'Idle', at: [0, 0, -1.8], turn: 0.1, from: 3.4 },
        ],
        text: 'They were the first donors. They were run too long, and too often, until only the running was left.' },
      { set: 'graveyard', seconds: 9, eye: [[1.9, 1, -16.4], [1.5, 0.9, -15.6]], look: [[-0.3, 1.9, -9], [-0.3, 2.1, -9]], sound: 'boss_roar',
        cast: [
          { role: 'giant', clip: 'Walk', at: [-1, 0, -7], to: [-0.6, 0, -10], turn: 3.14, speed: 0.5, height: 3.6 },
          { role: 'runner', clip: 'Fighting_stance', at: [0.5, 0, -13.8], turn: 0 },
        ],
        text: 'The largest of them were the strongest of us. The Programme gives those a name, and a poster.' },
      { set: 'graveyard', seconds: 8, eye: [[1.6, 1.5, -13.4], [0.8, 1.5, -14.2]], look: [[0, 1.3, -16], [0, 1.45, -16]], slam: 'It said please.', sound: 'boss_land',
        cast: [{ role: 'runner', clip: 'Idle', at: [0, 0, -16], turn: 0.4 }],
        text: 'The last one spoke, before the end. The microphones did not record it. You did.' },
    ],
  },
  {
    id: 'door',
    level: 25,
    title: 'The Door',
    ref: 'Unsigned — Recovered From a Trap Log',
    color: 0x5b21b6,
    emblem: { name: 'The Way Out', icon: 'door' },
    shots: [
      { set: 'hunt', seconds: 9, eye: [[8, 9, 99], [4.5, 7, 102.5]], look: [[0, 0, 116], [0, 0, 118]], sound: 'teleport',
        cast: [{ role: 'runner', clip: 'Walk', at: [0, 0, 107], to: [0, 0, 113] }],
        text: 'Behind the platform there is a maze. The voice has never mentioned it. That is how you know it matters.' },
      { set: 'hunt', seconds: 9, eye: [[0.8, 1.5, 147], [0.7, 1.5, 154]], look: [[0, 1.2, 142], [0, 1.2, 149]], sound: 'land',
        cast: [{ role: 'runner', clip: 'Jog', at: [0, 0, 142], to: [0, 0, 150.4] }],
        text: 'There are scratches on the walls at shoulder height. Someone was counting. Someone else went on counting after them.' },
      { set: 'box', seconds: 8, eye: [[-1.9, 1.7, -1.3], [-1.2, 1.7, -0.7]], look: [[0.2, 1.4, 0.7], [0.2, 1.4, 0.7]], sound: 'ui_error',
        cast: [
          { role: 'baron', clip: 'Damage_body', at: [-0.8, 0, 0.8], turn: 3.4, speed: 0.2 },
          { role: 'lady', clip: 'Idle', at: [0.4, 0, 0.6], turn: 3.5 },
          { role: 'viewer', clip: 'Idle', at: [1.7, 0, 0.9], turn: 3.7, from: 2 },
        ],
        text: 'In the quiet rooms the screens go black. For the first time, there are no odds.' },
      { set: 'hunt', seconds: 9, eye: [[1.4, 2.2, 146], [0.8, 1.9, 151]], look: [[0, 1.4, 156], [0, 1.4, 159]], sound: 'checkpoint',
        cast: [{ role: 'runner', clip: 'Walk', at: [0, 0, 150.5], to: [0, 0, 156.5] }],
        text: 'And then there is a door. It is an ordinary door. It is the first ordinary thing you have seen since you died.' },
      { set: 'vault', seconds: 9, eye: [[0.6, 1.5, 0.4], [0, 1.6, 4.6]], look: [[0, 1.45, -3], [0, 1.4, -4]], sound: 'prop_zap',
        text: 'In a rack, on no map, one small light goes out. An alarm should sound. None does.' },
      { set: 'home', seconds: 8, eye: [[-2.6, 1.8, 3.4], [-1, 1.4, 1.8]], look: [[0, 1, -0.4], [0, 0.95, -0.4]], sound: 'chat_message',
        cast: [{ role: 'mother', clip: 'Idle', at: [1.6, 0, -1.6], turn: 2.6 }],
        text: 'Far away, in a small kitchen, late at night, the telephone rings.' },
      { set: 'home', seconds: 8, eye: [[1, 1.6, 1.4], [0.7, 1.5, 0.5]], look: [[0.9, 1.35, -0.9], [0.9, 1.4, -0.9]], slam: 'It is you.', sound: 'level_up',
        cast: [{ role: 'mother', clip: 'Idle', at: [0.9, 0, -0.9], turn: 0.1, from: 1 }],
        text: 'It is not the Ministry. It is not a courtesy call.' },
    ],
  },
];

export const ALL_FILMS: StoryFilmDef[] = [OPENING_FILM, ...STORY_CHAPTERS];

/** Which shot is on screen at `time`, and how far into it. */
export function shotAt(film: StoryFilmDef, time: number): { index: number; local: number; shot: StoryShot } {
  let start = 0;
  for (let index = 0; index < film.shots.length; index++) {
    const shot = film.shots[index]!;
    if (time < start + shot.seconds || index === film.shots.length - 1) {
      return { index, local: Math.min(shot.seconds, Math.max(0, time - start)), shot };
    }
    start += shot.seconds;
  }
  throw new Error('a film needs at least one shot');
}

/** The chapters a level opens. */
export const openChapters = (level: number) => STORY_CHAPTERS.filter((c) => c.level <= level);

/** Chapters newly opened by going up from one level to another. */
export const chaptersBetween = (from: number, to: number) => STORY_CHAPTERS.filter((c) => c.level > from && c.level <= to);
