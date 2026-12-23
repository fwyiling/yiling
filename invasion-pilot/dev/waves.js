// Invasion Season 1's waves, from the Starblast wiki (Invasion, Invasion
// Tutorial, Aliens, Asteroids; read 2026-12-23).
// FROM THE WIKI: which aliens and levels come in each wave and in what order,
// what splits into what, what the big ones spawn and how often, what rocks and
// aliens drop, all gems of a wave, wave 1's counts and times, wave 8's 2 + 30,
// the 2 minutes before wave 1, no mine arming, weapons lost on death.
// NOT KNOWN: the other waves' counts. They're set so that a wave's gems come to
// the wiki's total, at shield / 4 a kill (which fits the wiki's 250 for a
// yellow Saucer, and wave 10 to within 5%).
// at = seconds into the wave, over = spread over; [code, level, how many]
const W = [
  { gems: 510, rocks: 40, at: [[5, 40, [[10, 0, 22]]], [60, 60, [[10, 0, 30]]], [120, 20, [[10, 1, 5]]]], box: [] },
  { gems: 665, rocks: 24, at: [[5, 30, [[10, 0, 20]]], [50, 30, [[10, 1, 10], [11, 0, 12]]], [100, 1, [[10, 3, 1]]]], box: [10, 11, 20, 21] },
  { gems: 1110, rocks: 28, at: [[5, 30, [[10, 1, 20]]], [50, 30, [[11, 0, 10], [11, 1, 12]]], [100, 1, [[12, 0, 1]]]], box: [10, 11, 20] },
  { gems: 1300, rocks: 40, shower: 1, at: [[25, 40, [[16, 0, 22]]]], box: [] },
  { gems: 1900, rocks: 30, star: 1, at: [[5, 30, [[10, 2, 8]]], [50, 30, [[16, 1, 8], [11, 2, 6], [14, 0, 8]]], [100, 1, [[15, 0, 2]]]], box: [41, 42] },
  { gems: 2140, rocks: 34, star: 1, at: [[5, 30, [[14, 1, 10], [17, 0, 12]]], [50, 30, [[17, 1, 8]]], [100, 1, [[19, 1, 1]]]], box: [10, 11, 20, 21] },
  { gems: 2100, rocks: 60, star: 1, at: [[5, 40, [[16, 2, 10]]], [80, 5, [[19, 0, 2], [12, 1, 1]]]], box: [10, 11, 12, 20, 21] },
  { gems: 3080, rocks: 80, star: 1, at: [[60, 1, [[16, 3, 2]]], [120, 20, [[17, 2, 30]]]], box: [] },
  { gems: 3680, rocks: 30, star: 1, at: [[5, 20, [[14, 2, 10]]], [40, 40, [[18, 1, 10], [16, 2, 6], [17, 1, 8]]], [110, 1, [[15, 0, 2], [15, 1, 1]]]], box: [41, 42] },
  { gems: 5150, rocks: 24, shower: .5, at: [[5, 30, [[11, 2, 12]]], [50, 30, [[16, 2, 8], [15, 0, 5]]], [130, 1, [[20, 1, 1]]]], box: [10, 11, 12, 20, 21, 40, 41, 42] }
];
// what comes out when one is killed (and those don't split again, but for the
// purple Chicken's), and what the big ones send out, every so many seconds
const SPLIT = { '10:1': [10, 0, 2], '10:2': [10, 0, 4], '10:3': [10, 1, 6, true], '11:1': [11, 0, 2], '11:2': [11, 1, 4], '16:1': [16, 0, 3], '16:2': [16, 1, 3], '17:1': [17, 0, 2], '14:2': [14, 0, 3], '18:1': [18, 0, 2] };
const SENDS = { '12:0': [11, 0, 5, 25], '12:1': [11, 2, 4, 30], '19:0': [17, 0, 4, 40], '19:1': [17, 1, 4, 30], '20:1': [19, 1, 2, 90] };
// weapons dropped by aliens: [wave] [code:level] (wave 9: "all types")
const LOOT = { 5: { '15:0': [12] }, 6: { '17:1': [10, 11, 20, 21] }, 9: { '*': [10, 11, 12, 20, 21, 41, 42] } };
const FRONT = { 11: 1, 14: 1, 15: 1, 17: 1, 18: 1, 13: 1 }, LASERS = { 14: 5, 18: 4 };
module.exports = { W, SPLIT, SENDS, LOOT, FRONT, LASERS };
