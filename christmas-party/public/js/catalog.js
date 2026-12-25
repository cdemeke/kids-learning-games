// The one list of games. The server and the phones both read it.
// min/max = how many people can play. mins = roughly how long a game lasts.
// little = works for kids who can't read yet. count = 3-2-1 before it starts.
export const APP_NAME = 'Ugly Sweater Club';
export const MAX_PLAYERS = 16;

export const GAMES = [
  { id: 'reindeer-race', name: 'Reindeer Race', min: 2, max: 16, mins: 1, age: 3, little: true, count: true, knit: 'crimson',
    blurb: 'Tap left, tap right, gallop home first.',
    how: ['Tap the two hooves one after the other to gallop.', 'Tap a carrot when it pops up for a burst of speed.', 'First to the finish line wins.'] },
  { id: 'santa-snooze', name: 'Santa Snooze', min: 2, max: 16, mins: 2, age: 4, little: true, count: true, knit: 'navy',
    blurb: 'Sneak to the cookies. Freeze when Santa wakes up!',
    how: ['Hold the button to tiptoe toward the cookies.', 'When Santa stirs, let go! If he wakes and sees you move, you slide back.', 'First to the cookies wins.'] },
  { id: 'stocking-stuffer', name: 'Stocking Stuffer', min: 1, max: 16, mins: 1, age: 3, little: true, count: true, knit: 'pine',
    blurb: 'Catch the treats, dodge the coal.',
    how: ['Slide your finger to move the stocking.', 'Catch treats for points. Gold stars are worth the most.', 'Coal knocks points off. Get the most points to win.'] },
  { id: 'hot-cocoa', name: 'Hot Cocoa', min: 3, max: 16, mins: 2, age: 4, little: true, count: true, knit: 'berry',
    blurb: "Pass the mug before it spills. Don't get caught with it!",
    how: ['When the cocoa lands on your phone, tap someone to pass it on.', 'Nobody knows when it will spill.', 'Fewest spills after five rounds wins. If you tie, the most passes wins.'] },
  { id: 'find-the-elf', name: 'Find the Elf', min: 1, max: 16, mins: 2, age: 3, little: true, count: true, knit: 'pine',
    blurb: 'Find the matching toy before everyone else!',
    how: ['Look at the picture at the top.', 'Find it in the pile and tap it. The faster you find it, the more you score.', 'A wrong tap freezes your fingers for a moment.'] },
  { id: 'jingle-count', name: 'Jingle Count', min: 1, max: 16, mins: 2, age: 5, little: true, count: true, knit: 'crimson',
    blurb: 'A quick peek. How many bells did you see?',
    how: ['Bells appear for a few seconds, then hide.', 'Guess how many there were.', 'The closer you are, the more you score.'] },
  { id: 'trivia', name: 'Christmas Trivia', min: 1, max: 16, mins: 3, age: 6, knit: 'navy',
    blurb: 'The Christmas story, songs, movies and food.',
    how: ['Everyone gets the same question.', 'Tap your answer. Answer correctly and quickly for extra points.', 'Get the most points in eight questions to win.'],
    opts: { key: 'deck', label: 'Questions', values: [['mix', 'A bit of everything'], ['bible', 'The Christmas story'], ['fun', 'Songs, movies and food'], ['little', 'Easy, for little ones']] } },
  { id: 'sketch-off', name: 'Sketch-Off', min: 3, max: 16, mins: 4, age: 4, knit: 'plum',
    blurb: 'Same silly prompt, one minute, vote for the best.',
    how: ['Everyone draws the same thing.', 'Then look at all the drawings and vote for your favorite.', 'Two rounds. Get the most votes to win.'] },
  { id: 'elf-impostor', name: 'Elf Impostor', min: 3, max: 12, mins: 5, age: 7, knit: 'pine',
    blurb: "Everyone knows the word, except one sneaky elf.",
    how: ['Everyone gets a secret word except the impostor, who only gets the topic.', 'Take turns giving one-word clues. Then vote for the impostor.', 'Catch them for 2 points. They get 3 for escaping, or 2 for guessing the word.'],
    opts: { key: 'rounds', label: 'Rounds', values: [['2', 'Two rounds'], ['1', 'One quick round'], ['3', 'Three rounds']] } },
  { id: 'charades', name: 'Reverse Charades', min: 3, max: 16, mins: 5, age: 5, knit: 'crimson',
    blurb: 'Take turns guessing while everyone else acts.',
    how: ['When your name comes up, guess what everyone else is acting out.', 'Actors stay silent. Tap "They got it!" for each correct guess.', 'If there are several names, guess together. Most words wins.'],
    opts: { key: 'deck', label: 'Words', values: [['easy', 'Easy, for little ones'], ['family', 'Everyone'], ['tricky', 'Tricky']] } },
  { id: 'who-said-that', name: 'Who Said That?', min: 3, max: 12, mins: 5, age: 8, knit: 'berry',
    blurb: 'Answer in secret, then guess who wrote what.',
    how: ['Write a funny answer and tap "Send answer".', 'Guess who wrote each answer. Pretend to guess on your own.', 'Get 1 point for each right guess and each person you fool.'] },
  { id: 'frosty-five', name: 'Frosty Five', min: 1, max: 16, mins: 4, age: 8, knit: 'navy',
    blurb: 'Race to crack the five-letter Christmas word.',
    how: ['Guess the five-letter word. You get six tries.', 'Green: right spot. Gold: in the word, wrong spot. Gray: not in it.', 'Fewest tries wins. Tied? Fastest wins it.'] },
];

export const gameById = (id) => GAMES.find((g) => g.id === id);

export const AVATARS = ['reindeer', 'snowman', 'gingerbread', 'penguin', 'polarbear', 'fox', 'elf', 'santa',
  'owl', 'robin', 'mouse', 'cat', 'moose', 'bunny', 'nutcracker', 'llama'];
