/* Content for the Arcade games. Numbers are rounded, commonly cited values;
   comparisons that are too close to call are filtered out by the games. */

/* ── Secret Word: kid-friendly 5-letter answers ── */
export const WORDS5 = (
  "apple beach brain bread brick bring brown brush candy chair chalk cheek chess chest chick child clean clock " +
  "cloud coast crane crown dance dream dress drink eagle earth extra faith field flame float flood floor flour " +
  "fruit giant glass globe grape grass green happy heart honey horse house juice knife laugh lemon light lucky " +
  "mango maize march metal money month mouse mouth music night ocean onion paint paper party peace pearl piano " +
  "pilot place plane plant plate power price queen quick quiet radio raise reach river robot rocky round royal " +
  "ruler salad sauce scale score shade shape share shark sheep shelf shine shirt shoes short skirt sleep smart " +
  "smile smoke snake space spoon sport stamp stand start steam stone storm story sugar sweet table teach teeth " +
  "thank tiger toast tooth torch tower track train trees truck trust uncle unity value video voice watch water " +
  "whale wheat wheel white world write young zebra baker bench blank blend block bloom board brave camel cards " +
  "chain charm cheer clear climb coral couch cream crisp daily dairy diary drama drawn eight elbow enjoy equal " +
  "fancy feast fence fifty first flags flash forty frame fresh frost goals grain gravy great guard guest guide " +
  "habit heavy hello hobby ideas jelly jolly juicy kites label lunch magic match medal melon mercy mixer model " +
  "moral motor movie nurse olive orbit owner panda peach petal phone photo pizza plain plums press prize proud " +
  "puppy purse quilt rhyme rider roast rocket salty sandy seven shell skate skill slide snack solar spark spice " +
  "spine stars sunny swing taste thumb tiles timer tired title toddy tulip vivid wagon waves windy wings yummy"
).split(" ").filter((w) => w.length === 5);

/* ── Word Ladder: dense word sets so one-letter steps connect ── */
export const WORDS3 = (
  "ace act add age ago aid aim air all and ant any ape arc are arm art ask ate bad bag ban bar bat bay bed bee beg " +
  "bet bid big bin bit bog boo bow box boy bud bug bun bus but buy cab can cap car cat cot cow cry cub cup cut dad " +
  "dam day den dew did die dig dim dip dog dot dry due dug ear eat egg elf end era eve eye fan far fat fed fee few " +
  "fig fin fir fit fix fly fog for fox fry fun fur gap gas get gig god got gum gun gut guy had ham has hat hay hen " +
  "her hid him hip his hit hog hop hot how hub hug hum hut ice ill ink inn jam jar jaw jet jig job jog joy jug keg " +
  "key kid kin kit lab lad lag lap law lay leg let lid lie lip lit log lot low mad man map mat may men met mix mob " +
  "mod mom mop mud mug nap net new nil nod not now nut oak oar oat odd off oil old one orb our out owl own pad pal " +
  "pan pat paw pay pea peg pen pet pie pig pin pit pod pop pot pub pug pun pup put rag ram ran rap rat raw ray red " +
  "rib rid rig rim rip rob rod rot row rub rug run rut sad sag sap sat saw say sea set sew she shy sin sip sir sit " +
  "six ski sky sly sob sod son sow soy spa spy sub sum sun tab tag tan tap tar tea ten tie tin tip toe ton top toy " +
  "try tub tug two urn use van vat vet wag war was wax way web wed wet who why wig win wit won wow yak yam yes yet " +
  "zap zip zoo"
).split(" ");

export const WORDS4 = (
  "able acts aged aids aims arch area arms army bake bald ball band bang bank bare bark barn base bath bead beak " +
  "beam bean bear beat beds beef been beer bees bell belt bend bent best bike bill bind bird bite blow blue boat " +
  "body boil bold bolt bone book boot bore born boss both bowl bulb bull bump burn bush busy cake calf call calm " +
  "came camp cane cape card care cart case cash cast cave cell chin chip city clap claw clay clip club coal coat " +
  "code coin cold colt comb come cook cool cope copy cord core corn cost crab crew crop crow cube cure curl dark " +
  "darn dart dash date dawn days dead deaf deal dear deck deep deer desk dial dice died diet dime dine dirt dish " +
  "dive dock does doll dome done door dose dove down drag draw drew drip drop drum duck dull dust duty each earn " +
  "east easy edge face fact fade fail fair fake fall fame farm fast fate fear feed feel feet fell felt file fill " +
  "film find fine fire firm fish fist five flag flat flew flip flow foal foam fold folk food fool foot fork form " +
  "fort four fowl free frog from fuel full fund gain game gate gave gear gift girl give glad glow glue goal goat " +
  "gold golf gone good gown grab gray grew grey grid grin grip grow gulf hail hair half hall hand hang hard hare " +
  "harm hate have hawk head heal heap hear heat held hell help herb herd here hero hide high hill hint hire hold " +
  "hole home hood hook hope horn hose host hour huge hunt hurt idea inch iron item jail joke jump just keen keep " +
  "kept kick kids kill kind king kiss kite knee knew knit knot know lace lack lady laid lake lamb lamp land lane " +
  "last late lazy lead leaf leak lean leap left lend lens less lick life lift like lime line link lion list live " +
  "load loaf loan lock long look loop lord lose loss lost loud love luck lump lung made mail main make male mane " +
  "many mark mask mass mast mate meal mean meat meet melt mild milk mill mind mine mint miss mist mode mole mood " +
  "moon more most moth move much mule must name near neat neck need nest news next nice nine nose note oath once " +
  "only open oven over pace pack page paid pain pair pale palm pane park part pass past path peak pear peel pest " +
  "pick pier pile pill pine pink pint pipe plan play plot plug plum poem poet pole pond pony pool poor pork port " +
  "pose post pour pull pump pure push race rack raft rage raid rail rain rake ramp rang rank rare rate read real " +
  "rear rent rest rice rich ride ring ripe rise risk road roar robe rock rode role roll roof room root rope rose " +
  "ruby rude rule rush rust safe said sail salt same sand sang save seal seat seed seek seem seen self sell send " +
  "sent ship shoe shop shot show shut sick side sigh sign silk sing sink site size skin skip slab slam slip slow " +
  "snow soak soap sock soft soil sold sole some song soon sore sort soul soup sour spin spot star stay stem step " +
  "stir stop such suit sung sunk sure swim tail take tale talk tall tame tank tape task team tear tell tend tent " +
  "term test text than that them then they thin this tide tidy tile till time tiny tire toad toes told toll tone " +
  "took tool tops torn tour town toys trap tray tree trip true tube tune turn twin type unit upon used vase vast " +
  "verb very vest view vote wade wage wait wake walk wall want ward warm warn wash wave weak wear week well went " +
  "were west what when whip wide wife wild will wind wine wing wink wire wise wish with woke wolf wood wool word " +
  "wore work worm wrap yard yarn year yell your zero zone"
).split(" ");

/* ── Emoji Riddle ── */
export const EMOJI = [
  // Compound words
  ...[
    ["🌞🌻", "Sunflower"], ["🧈🪰", "Butterfly"], ["🌧️🏹", "Rainbow"], ["🔥🪰", "Firefly"], ["🌙💡", "Moonlight"],
    ["⭐🐟", "Starfish"], ["🦶⚽", "Football"], ["🧺⚽", "Basketball"], ["✋👜", "Handbag"], ["🍳🎂", "Pancake"],
    ["🐴👞", "Horseshoe"], ["🌊🐴", "Seahorse"], ["🌧️🧥", "Raincoat"], ["❄️👨", "Snowman"], ["🔑🕳️", "Keyhole"],
    ["🌞👓", "Sunglasses"], ["🍿🌽", "Popcorn"], ["📖🐛", "Bookworm"], ["🧠🌪️", "Brainstorm"], ["🥚🌱", "Eggplant"],
    ["🌍🫨", "Earthquake"], ["🏠🔨", "Homework"], ["👂💍", "Earring"], ["🦷🖌️", "Toothbrush"], ["💧🍉", "Watermelon"],
    ["🐉🪰", "Dragonfly"], ["🌧️💧", "Raindrop"], ["🌳🏠", "Treehouse"], ["🛏️⏰", "Bedtime"], ["🌞⬆️", "Sunrise"],
    ["🌞⬇️", "Sunset"], ["🧊🍦", "Ice cream"], ["🥜🧈", "Peanut butter"], ["🔥🎆", "Fireworks"], ["⭐🎸", "Rock star"],
    ["🐌✉️", "Snail mail"], ["🎂🎉", "Birthday party"], ["☕🫖", "Teapot"], ["🌈🐟", "Rainbow fish"], ["🏝️🌴", "Palm tree"],
  ].map(([e, a]) => ({ e, a, k: "word" })),
  // Movies
  ...[
    ["🦁👑", "The Lion King"], ["❄️👸", "Frozen"], ["🐠🔍", "Finding Nemo"], ["🧸🤠", "Toy Story"], ["🕷️🧑", "Spider-Man"],
    ["🐼🥋", "Kung Fu Panda"], ["🚗⚡", "Cars"], ["🐭👨‍🍳", "Ratatouille"], ["🦖🏝️", "Jurassic Park"], ["🐻🐍👦", "The Jungle Book"],
    ["🧙‍♂️⚡👓", "Harry Potter"], ["🎈🏠", "Up"], ["🤖🌱", "WALL-E"], ["🐉🧒", "How to Train Your Dragon"],
    ["🐧🎶", "Happy Feet"], ["🧜‍♀️🌊", "The Little Mermaid"], ["🍫🏭", "Charlie and the Chocolate Factory"], ["🦍🏙️", "King Kong"],
    ["👸🐸", "The Princess and the Frog"], ["🐒🗡️👑", "Black Panther"],
  ].map(([e, a]) => ({ e, a, k: "movie" })),
  // Jobs
  ...[
    ["🩺🏥", "Doctor"], ["👨‍🍳🍲", "Chef"], ["✈️🧑‍✈️", "Pilot"], ["🚒🔥", "Firefighter"], ["🧑‍🌾🌽", "Farmer"],
    ["🧑‍🏫📚", "Teacher"], ["🦷😁", "Dentist"], ["🧑‍🚀🚀", "Astronaut"], ["🎨🖌️", "Painter"], ["⚖️👨‍⚖️", "Judge"],
    ["📸🧑", "Photographer"], ["🔧🚗", "Mechanic"], ["🐾🩺", "Vet"], ["📰✍️", "Journalist"], ["🧱🏗️", "Builder"],
  ].map(([e, a]) => ({ e, a, k: "job" })),
];

/* ── Who Am I?: clues from vague to giveaway ── */
export const WHO = [
  { a: "Cheetah", k: "animal", c: ["I'm a big cat.", "I live on the African savannah.", "My spots are solid black dots.", "I'm the fastest land animal."] },
  { a: "Elephant", k: "animal", c: ["I'm a plant-eating mammal.", "I can weigh over 5 tonnes.", "Some of my teeth grow into tusks.", "I drink and smell with my trunk."] },
  { a: "Giraffe", k: "animal", c: ["I eat leaves.", "I live in Africa.", "My tongue is about half a metre long.", "I'm the tallest animal on Earth."] },
  { a: "Octopus", k: "animal", c: ["I live in the sea.", "I have no bones.", "I have three hearts.", "I have eight arms."] },
  { a: "Penguin", k: "animal", c: ["I'm a bird.", "I can't fly.", "I'm a brilliant swimmer.", "Many of us live in Antarctica."] },
  { a: "Camel", k: "animal", c: ["I live in dry places.", "I can go days without drinking.", "My hump stores fat, not water.", "I'm called the ship of the desert."] },
  { a: "Bat", k: "animal", c: ["I'm a mammal.", "I'm busy at night.", "I find food using echoes.", "I'm the only mammal that can truly fly."] },
  { a: "Bee", k: "animal", c: ["I'm an insect.", "I live with thousands of others.", "I help flowers make seeds.", "I make honey."] },
  { a: "Chameleon", k: "animal", c: ["I'm a reptile.", "My eyes can move separately.", "My tongue shoots out to catch insects.", "I can change colour."] },
  { a: "Ostrich", k: "animal", c: ["I'm a bird.", "I can't fly but I run very fast.", "I lay the biggest egg of any living bird.", "I'm the largest bird in the world."] },
  { a: "Hippo", k: "animal", c: ["I'm a huge mammal.", "I spend my days in water.", "My name means 'river horse'.", "I eat grass but I'm one of Africa's most dangerous animals."] },
  { a: "Owl", k: "animal", c: ["I'm a bird.", "I hunt at night.", "I can turn my head a very long way round.", "I hoot."] },
  { a: "Dolphin", k: "animal", c: ["I live in the sea.", "I breathe air.", "I talk with clicks and whistles.", "I'm a clever mammal, not a fish."] },
  { a: "Crocodile", k: "animal", c: ["I'm a reptile.", "I live in rivers and swamps.", "My family was around in the time of the dinosaurs.", "I lie still in the water, then snap with powerful jaws."] },
  { a: "Mount Kilimanjaro", k: "place", c: ["I'm in East Africa.", "I'm a sleeping volcano.", "Snow sits on my top even near the equator.", "I'm the highest mountain in Africa."] },
  { a: "Lake Victoria", k: "place", c: ["I'm in East Africa.", "Kenya, Uganda and Tanzania share me.", "The White Nile flows out of me.", "I'm Africa's largest lake."] },
  { a: "The Sahara", k: "place", c: ["I'm in Africa.", "I'm very hot and dry.", "I cover much of North Africa.", "I'm the largest hot desert in the world."] },
  { a: "Nairobi", k: "place", c: ["I'm a city.", "I have a national park inside my borders.", "My name comes from Maasai words for 'cool water'.", "I'm the capital of Kenya."] },
  { a: "Mombasa", k: "place", c: ["I'm a Kenyan city.", "I'm by the Indian Ocean.", "Fort Jesus is here.", "I'm Kenya's main port."] },
  { a: "Mount Everest", k: "place", c: ["I'm in Asia.", "I'm in the Himalayas.", "I sit on the border of Nepal and China.", "I'm the highest mountain on Earth."] },
  { a: "The Moon", k: "place", c: ["I'm in space.", "I have no air to breathe.", "People first walked on me in 1969.", "I travel around the Earth."] },
  { a: "Mars", k: "place", c: ["I'm a planet.", "I have two small moons.", "Robot rovers drive across me.", "I'm called the Red Planet."] },
  { a: "Antarctica", k: "place", c: ["I'm a continent.", "I'm the coldest place on Earth.", "No country owns me.", "Penguins live on my coasts."] },
  { a: "The Sun", k: "place", c: ["I'm in space.", "I'm a star.", "My light takes about 8 minutes to reach Earth.", "The Earth goes around me."] },
  { a: "Wangari Maathai", k: "person", c: ["I'm from Kenya.", "I started the Green Belt Movement.", "I got people to plant millions of trees.", "I was the first African woman to win the Nobel Peace Prize."] },
  { a: "Eliud Kipchoge", k: "person", c: ["I'm a Kenyan athlete.", "I run marathons.", "I won Olympic marathon gold twice.", "I was the first person to run a marathon distance in under two hours."] },
  { a: "Nelson Mandela", k: "person", c: ["I'm from South Africa.", "I spent 27 years in prison.", "I won the Nobel Peace Prize.", "I became South Africa's first Black president."] },
  { a: "Albert Einstein", k: "person", c: ["I was a scientist.", "I was born in Germany.", "I came up with the theory of relativity.", "E = mc² is my famous equation."] },
  { a: "Isaac Newton", k: "person", c: ["I was a scientist from England.", "I showed white light is made of colours.", "I wrote the three laws of motion.", "A falling apple is linked to my ideas about gravity."] },
  { a: "Jomo Kenyatta", k: "person", c: ["I'm from Kenya.", "I was jailed by the colonial government.", "I led Kenya to independence in 1963.", "I was Kenya's first president."] },
  { a: "Neil Armstrong", k: "person", c: ["I was an astronaut.", "I was American.", "I flew on Apollo 11.", "I was the first person to walk on the Moon."] },
  { a: "Marie Curie", k: "person", c: ["I was a scientist.", "I was born in Poland.", "I studied radioactivity.", "I was the first person to win two Nobel Prizes."] },
  { a: "Leonardo da Vinci", k: "person", c: ["I was from Italy.", "I was an inventor and an artist.", "I sketched flying machines 500 years ago.", "I painted the Mona Lisa."] },
  { a: "Lupita Nyong'o", k: "person", c: ["I'm Kenyan.", "I'm an actor.", "I starred in Black Panther.", "I won an Oscar for 12 Years a Slave."] },
  { a: "Faith Kipyegon", k: "person", c: ["I'm a Kenyan athlete.", "I run middle distance.", "I've set world records in the 1500 m and the mile.", "I've won Olympic 1500 m gold three times."] },
  { a: "Thomas Edison", k: "person", c: ["I was an American inventor.", "I invented the phonograph.", "I held over 1,000 patents.", "I made a long-lasting electric light bulb."] },
];

/* ── Higher or Lower ── */
export const HL = [
  { m: "Top speed", u: "km/h", items: [["Cheetah", 110], ["Lion", 80], ["Greyhound", 70], ["Zebra", 64], ["Giraffe", 60],
    ["Usain Bolt", 44], ["Elephant", 40], ["Hippo", 30], ["Squirrel", 20], ["Chicken", 14], ["Tortoise", 0.3], ["Garden snail", 0.05]] },
  { m: "Height", u: "m", items: [["Mount Everest", 8849], ["Mount Kilimanjaro", 5895], ["Mount Kenya", 5199],
    ["Mont Blanc", 4806], ["Mount Elgon", 4321], ["Mount Fuji", 3776], ["Burj Khalifa", 828], ["Eiffel Tower", 330], ["Great Pyramid of Giza", 139]] },
  { m: "Length", u: "km", items: [["River Nile", 6650], ["River Congo", 4700], ["River Niger", 4180], ["Mississippi River", 3730],
    ["Zambezi River", 2570], ["Tana River", 1000], ["River Thames", 346]] },
  { m: "Population (millions, approx.)", u: "million", items: [["India", 1440], ["USA", 340], ["Nigeria", 230], ["Ethiopia", 130],
    ["Japan", 124], ["Egypt", 115], ["Tanzania", 68], ["Kenya", 56], ["Uganda", 50], ["Ghana", 34], ["Rwanda", 14], ["Botswana", 2.6]] },
  { m: "Diameter", u: "km", items: [["Jupiter", 139820], ["Saturn", 116460], ["Uranus", 50724], ["Earth", 12742],
    ["Mars", 6779], ["Mercury", 4879], ["The Moon", 3474]] },
  { m: "Weight (adult, approx.)", u: "kg", items: [["Blue whale", 150000], ["African elephant", 6000], ["Hippo", 1500],
    ["Giraffe", 1200], ["Lion", 190], ["Ostrich", 110], ["Cheetah", 50], ["Chicken", 2.5]] },
];

/* ── Closest Wins ── */
export const ESTIMATES = [
  { q: "How many seconds are in one hour?", a: 3600, min: 0, max: 10000 },
  { q: "How many minutes are in one day?", a: 1440, min: 0, max: 5000 },
  { q: "How many hours are in one week?", a: 168, min: 0, max: 500 },
  { q: "How many bones are in an adult human body?", a: 206, min: 0, max: 500 },
  { q: "How many keys does a standard piano have?", a: 88, min: 0, max: 200 },
  { q: "How many counties does Kenya have?", a: 47, min: 0, max: 100 },
  { q: "How many countries are in Africa?", a: 54, min: 0, max: 100 },
  { q: "In which year did Kenya become independent?", a: 1963, min: 1900, max: 2000 },
  { q: "How many teeth does an adult usually have?", a: 32, min: 0, max: 60 },
  { q: "How tall is Mount Kenya, in metres?", a: 5199, min: 0, max: 10000 },
  { q: "At what temperature (°C) does water boil at sea level?", a: 100, min: 0, max: 300 },
  { q: "How many squares are on a chessboard?", a: 64, min: 0, max: 150 },
  { q: "How long is a marathon, in km (rounded)?", a: 42, min: 0, max: 100 },
  { q: "How many days are in a leap year?", a: 366, min: 300, max: 400 },
  { q: "How many elements are in the periodic table?", a: 118, min: 0, max: 250 },
  { q: "About how many km is it from Nairobi to Mombasa by road?", a: 480, min: 0, max: 1500 },
  { q: "About how many years old are the Pyramids of Giza?", a: 4500, min: 0, max: 10000 },
  { q: "About how many kg does an adult male African elephant weigh?", a: 6000, min: 0, max: 15000 },
  { q: "About how many times a minute does an adult heart beat at rest?", a: 70, min: 0, max: 200 },
  { q: "How many minutes does a football match last (without extra time)?", a: 90, min: 0, max: 200 },
  { q: "About how fast does sound travel in air, in metres per second?", a: 343, min: 0, max: 1000 },
  { q: "How many days does the Moon take to go round the Earth (rounded)?", a: 27, min: 0, max: 60 },
  { q: "How many players are on the pitch in a football match (both teams)?", a: 22, min: 0, max: 50 },
  { q: "How many hearts does an octopus have?", a: 3, min: 0, max: 10 },
  { q: "How many legs do 7 spiders have altogether?", a: 56, min: 0, max: 100 },
  { q: "How many metres are in 3.5 km?", a: 3500, min: 0, max: 10000 },
  { q: "How many grams are in 2.25 kg?", a: 2250, min: 0, max: 5000 },
  { q: "How many weeks are in a year (rounded)?", a: 52, min: 0, max: 100 },
];

/* ── Fuse: true/false facts ── */
export const FACTS = [
  ["An octopus has three hearts.", true], ["Bats are mammals.", true], ["The Sun is a star.", true],
  ["Lake Victoria is Africa's largest lake.", true], ["Kenya has 47 counties.", true], ["Spiders have eight legs.", true],
  ["Penguins cannot fly.", true], ["Sound travels faster in water than in air.", true], ["Venus is hotter than Mercury.", true],
  ["A group of lions is called a pride.", true], ["Mount Kenya is Kenya's highest mountain.", true],
  ["The human heart has four chambers.", true], ["Light travels faster than sound.", true], ["Kenya became independent in 1963.", true],
  ["Sharks are fish.", true], ["A tomato is a fruit.", true], ["Plants make their food using sunlight.", true],
  ["The Nile flows into the Mediterranean Sea.", true], ["Whales breathe air.", true], ["The Moon has no air.", true],
  ["The Sun goes round the Earth.", false], ["Bats are blind.", false], ["Spiders are insects.", false], ["Whales are fish.", false],
  ["Mount Kilimanjaro is in Kenya.", false], ["Mars is the biggest planet.", false], ["Penguins live at the North Pole.", false],
  ["Nairobi is on the coast.", false], ["A triangle has four sides.", false], ["Ice sinks in water.", false],
  ["Humans have three lungs.", false], ["The Indian Ocean is the biggest ocean.", false], ["Lightning never strikes the same place twice.", false],
  ["Ostriches bury their heads in the sand.", false], ["Goldfish only remember things for 3 seconds.", false],
  ["The Great Wall of China can be seen from the Moon with bare eyes.", false], ["Snakes are mammals.", false],
  ["Mombasa is Kenya's capital city.", false], ["The Earth is flat.", false], ["Frogs are reptiles.", false],
];

/* ── Grid Hunt themes ── */
export const GRID_THEMES = {
  Animals: ["LION", "ZEBRA", "HIPPO", "RHINO", "TIGER", "MONKEY", "GIRAFFE", "CAMEL", "SNAKE", "EAGLE", "SHARK", "PANDA", "OTTER", "HYENA"],
  Space: ["PLANET", "COMET", "ORBIT", "MOON", "STAR", "GALAXY", "ROCKET", "MARS", "VENUS", "SATURN", "METEOR", "SOLAR"],
  Fruits: ["MANGO", "APPLE", "BANANA", "ORANGE", "LEMON", "GRAPE", "PAPAYA", "GUAVA", "MELON", "PEACH", "PLUM", "CHERRY"],
  "Kenyan towns": ["NAIROBI", "KISUMU", "MOMBASA", "NAKURU", "ELDORET", "THIKA", "NYERI", "MERU", "KITALE", "MALINDI", "LAMU", "GARISSA"],
  Body: ["HEART", "BRAIN", "LUNGS", "LIVER", "ELBOW", "KNEE", "ANKLE", "SKULL", "TEETH", "THUMB", "SPINE", "WRIST"],
  Sports: ["SOCCER", "RUGBY", "TENNIS", "CHESS", "HOCKEY", "BOXING", "GOLF", "SWIM", "CRICKET", "NETBALL", "KARATE", "SKATE"],
  Science: ["ATOM", "CELL", "FORCE", "ENERGY", "MAGNET", "OXYGEN", "LIGHT", "SOUND", "GRAVITY", "METAL", "LIQUID", "VAPOUR"],
  Weather: ["RAIN", "CLOUD", "STORM", "SUNNY", "WINDY", "THUNDER", "FROST", "MIST", "SNOW", "HAIL", "DROUGHT", "BREEZE"],
};

/* ── Flip Frenzy pictures ── */
export const FLIP_SET = ["🦁", "🐘", "🦒", "🦓", "🐊", "🦩", "🐢", "🦋", "🐝", "🐬", "🦉", "🐙", "🍉", "🍍", "🥭", "🍌",
  "⚽", "🏀", "🎸", "🚀", "🌍", "🌙", "⭐", "🌈", "🔥", "💎", "🎈", "🍕"];

/* ── Map Drop: African countries by the names in the map file ── */
export const AFRICA = {
  "Algeria": "Algeria", "Angola": "Angola", "Benin": "Benin", "Botswana": "Botswana", "Burkina Faso": "Burkina Faso",
  "Burundi": "Burundi", "Cameroon": "Cameroon", "Central African Rep.": "Central African Republic", "Chad": "Chad",
  "Congo": "Republic of the Congo", "Côte d'Ivoire": "Côte d'Ivoire", "Dem. Rep. Congo": "DR Congo", "Djibouti": "Djibouti",
  "Egypt": "Egypt", "Eq. Guinea": "Equatorial Guinea", "Eritrea": "Eritrea", "eSwatini": "Eswatini", "Ethiopia": "Ethiopia",
  "Gabon": "Gabon", "Gambia": "The Gambia", "Ghana": "Ghana", "Guinea": "Guinea", "Guinea-Bissau": "Guinea-Bissau",
  "Kenya": "Kenya", "Lesotho": "Lesotho", "Liberia": "Liberia", "Libya": "Libya", "Madagascar": "Madagascar",
  "Malawi": "Malawi", "Mali": "Mali", "Mauritania": "Mauritania", "Morocco": "Morocco", "Mozambique": "Mozambique",
  "Namibia": "Namibia", "Niger": "Niger", "Nigeria": "Nigeria", "Rwanda": "Rwanda", "S. Sudan": "South Sudan",
  "Senegal": "Senegal", "Sierra Leone": "Sierra Leone", "Somalia": "Somalia", "South Africa": "South Africa",
  "Sudan": "Sudan", "Tanzania": "Tanzania", "Togo": "Togo", "Tunisia": "Tunisia", "Uganda": "Uganda",
  "W. Sahara": "Western Sahara", "Zambia": "Zambia", "Zimbabwe": "Zimbabwe", "Somaliland": "Somaliland",
};
/** Countries younger players start with: big or well known. */
export const AFRICA_EASY = ["Kenya", "Tanzania", "Uganda", "Ethiopia", "Somalia", "Egypt", "Nigeria", "South Africa", "Dem. Rep. Congo",
  "Sudan", "Libya", "Algeria", "Morocco", "Madagascar", "Angola", "Namibia", "Mozambique", "Zambia", "Chad", "Niger", "Mali"];
