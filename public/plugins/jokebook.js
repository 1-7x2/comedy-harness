// Hidden plugins: the joke book behind the joke plugin.
// One joke per line: type | setup | punchline | key words | why it is funny.
//   key words: words that must all be in a message for it to be this joke ("a/b" = either; typos are allowed).
//   For knock-knock jokes the setup is the name ("Lettuce") and the punchline answers "Lettuce who?".
// All of these are old, widely told jokes. The "why" lines are written for this app.
export const JOKES = `
dad | Why don't scientists trust atoms? | Because they make up everything. | scientist/scientists trust atom/atoms | "Make up" means both "form" (atoms make up all matter) and "invent lies", so the atoms sound like liars.
anti | Why did the chicken cross the road? | To get to the other side. | chicken cross road | The classic anti-joke: you expect a clever twist and get the plain, obvious reason. Some also hear a dark second meaning: "the other side" = the afterlife.
dad | Why did the chicken cross the playground? | To get to the other slide. | chicken cross playground | A twist on the road joke: "other slide" sounds like "other side", and playgrounds have slides.
dad | Why did the turkey cross the road? | To prove he wasn't chicken. | turkey cross road | "Chicken" also means a coward, so the turkey proves it's brave (and not a chicken).
dark | Why did the chicken go to the séance? | To get to the other side. | chicken seance/séance | A séance contacts the dead, so "the other side" here plainly means the afterlife.
dad | Why did the PowerPoint presentation cross the road? | To get to the other slide. | powerpoint/presentation cross road | "Other slide" sounds like "other side", and presentations are made of slides.
dad | What do you call a fake noodle? | An impasta. | fake noodle | "Impasta" sounds like "impostor" (a fake) and has "pasta" (a noodle) in it.
dad | Why couldn't the bicycle stand up by itself? | It was two tired. | bicycle/bike stand | "Two tired" sounds like "too tired", and a bicycle literally has two tires.
dad | What do you call a bear with no teeth? | A gummy bear. | bear teeth | A gummy bear is a candy, and "gummy" also means toothless (only gums).
dad | Why did the scarecrow win an award? | Because he was outstanding in his field. | scarecrow award/prize | "Outstanding in his field" means excellent at his job, and a scarecrow literally stands out in a field.
dad | I'm reading a book about anti-gravity. | It's impossible to put down. | book anti-gravity/antigravity | "Impossible to put down" means a gripping book, and an anti-gravity book literally can't be put down.
dad | Did you hear about the restaurant on the moon? | Great food, no atmosphere. | restaurant moon | "Atmosphere" means the mood of a place, and the moon has no air (no atmosphere).
dad | Why don't eggs tell jokes? | They'd crack each other up. | eggs/egg joke/jokes | "Crack each other up" means make each other laugh, and eggs literally crack.
dad | What do you call cheese that isn't yours? | Nacho cheese. | cheese yours | "Nacho cheese" sounds like "not your cheese".
dad | I only know 25 letters of the alphabet. | I don't know y. | 25/twenty-five letters alphabet | The missing 26th letter is Y, which sounds like "why".
dad | How do you organize a space party? | You planet. | organize/organise space party | "Planet" sounds like "plan it".
dad | Why did the math book look so sad? | Because it had too many problems. | math/maths book sad | "Problems" are both worries and math exercises.
dad | What does a cloud wear under his raincoat? | Thunderwear. | cloud wear raincoat | "Thunderwear" blends thunder (from clouds) and underwear.
dad | What did the ocean say to the beach? | Nothing, it just waved. | ocean say beach | Oceans make waves, and "waved" is also a silent hello.
dad | Why did the golfer bring two pairs of pants? | In case he got a hole in one. | golfer pants/trousers | "A hole in one" is a perfect golf shot, and also a hole torn in your pants.
dad | What do you call a deer with no eyes? | No idea. | deer no eyes | "No idea" sounds like "no-eye deer".
dad | What do you call a deer with no eyes and no legs? | Still no idea. | deer eyes legs | A deer that can't move is "still", so it's a still no-eye deer: "still no idea".
dad | Want to hear a joke about construction? | I'm still working on it. | joke construction | "Still working on it" means the joke isn't ready, like a building under construction.
dad | I used to hate facial hair, | but then it grew on me. | hate facial hair | "Grew on me" means I came to like it, and facial hair literally grows on your face.
dad | Why can't a nose be 12 inches long? | Because then it would be a foot. | nose 12/twelve inches | 12 inches make a foot (the length), and a foot is also a body part, not a nose.
dad | What is a skeleton's least favorite room? | The living room. | skeleton room | A skeleton is dead, so the "living" room is the last place it belongs.
dad | Why didn't the skeleton go to the party? | He had no body to go with. | skeleton party | "No body" sounds like "nobody" (no one to go with), and a skeleton literally has no body.
dad | Why don't skeletons fight each other? | They don't have the guts. | skeletons/skeleton fight | "Guts" means courage, and skeletons literally have no guts (insides).
dad | Why did the cookie go to the doctor? | Because it felt crummy. | cookie doctor | "Crummy" means feeling bad, and a cookie is made of crumbs.
dad | What do you call a pig that does karate? | A pork chop. | pig karate | A pork chop is a cut of meat, and a karate "chop" is a strike.
dad | What do you call a sleeping bull? | A bulldozer. | sleeping bull | "Bulldozer" sounds like "bull dozer": a bull that dozes (sleeps).
dad | Why did the tomato turn red? | Because it saw the salad dressing. | tomato red/blush | "Dressing" is salad sauce and also getting dressed, so the tomato blushed at the salad changing.
dad | What did one wall say to the other? | I'll meet you at the corner. | wall say other | Two walls literally meet at a corner.
dad | Why do cows wear bells? | Because their horns don't work. | cows/cow bells/bell | "Horns" are a cow's horns and also car horns you honk.
dad | What do you call a cow with no legs? | Ground beef. | cow no legs | "Ground beef" is minced meat, and a legless cow sits on the ground.
dad | I'm afraid for the calendar. | Its days are numbered. | afraid calendar | "Its days are numbered" means it will soon end, and a calendar's days are literally numbered.
dad | What do you call a dinosaur with an extensive vocabulary? | A thesaurus. | dinosaur vocabulary | "Thesaurus" (a book of synonyms) sounds like a dinosaur name (-saurus).
dad | What did the grape do when it got stepped on? | It let out a little wine. | grape stepped | "Wine" (made from crushed grapes) sounds like "whine" (complain).
dad | Why did the coffee file a police report? | It got mugged. | coffee police/report | "Mugged" means robbed, and coffee is served in a mug.
dad | What do you call an alligator in a vest? | An investigator. | alligator vest | "Investigator" sounds like "in-vest-(all)igator".
dad | How do you make a tissue dance? | Put a little boogie in it. | tissue dance | "Boogie" is a dance and sounds like "booger", which ends up in a tissue.
dad | Why don't oysters donate to charity? | Because they're shellfish. | oysters/oyster charity/donate | "Shellfish" sounds like "selfish".
dad | Why are elevator jokes so good? | They work on so many levels. | elevator jokes/joke | "On many levels" means in many ways, and elevators go between building levels.
dad | What do you call a can opener that doesn't work? | A can't opener. | can opener work | It can't open, so it's a "can't opener".
dad | I don't trust stairs. | They're always up to something. | trust stairs | "Up to something" means scheming, and stairs literally go up to something.
dad | What did the zero say to the eight? | Nice belt. | zero say eight | An 8 looks like a 0 with a belt tightened around the middle.
dad | Why do bees have sticky hair? | Because they use honeycombs. | bees/bee sticky hair | A honeycomb is a bee's wax home, and a comb is also for hair.
dad | I told my wife she was drawing her eyebrows too high. | She looked surprised. | drawing eyebrows high | Eyebrows drawn too high make a face look surprised, and she was also genuinely surprised by the comment.
dad | What do you call a belt made of watches? | A waist of time. | belt watches | "Waist of time" sounds like "waste of time", and a belt goes around the waist.
dad | Why did the man put his money in the freezer? | He wanted cold, hard cash. | money freezer | "Cold hard cash" means real money, and frozen money is literally cold and hard.
dad | Why couldn't the leopard play hide and seek? | Because he was always spotted. | leopard hide seek | "Spotted" means seen, and leopards have spots.
dad | What do you call a magic dog? | A labracadabrador. | magic dog | "Labracadabrador" blends Labrador (a dog breed) and abracadabra (a magic word).
dad | What did the buffalo say when his son left for college? | Bison. | buffalo son | "Bison" (another word for buffalo) sounds like "bye, son".
dad | Where do fish keep their money? | In the riverbank. | fish money/keep | A riverbank is the side of a river, and a bank keeps money.
dad | Why are ghosts such bad liars? | Because you can see right through them. | ghosts/ghost liars/lie/lying | "See right through" someone means spotting their lie, and ghosts are see-through.
dad | Why did the banana go to the doctor? | It wasn't peeling well. | banana doctor | "Peeling" sounds like "feeling", and bananas have peels.
dad | What do you call a snowman with a six-pack? | An abdominal snowman. | snowman six-pack/sixpack/abs | "Abdominal snowman" sounds like "Abominable Snowman" (the yeti); abdominal = stomach muscles.
dad | Why was the computer cold? | It left its Windows open. | computer cold | Windows are both house windows and the Microsoft operating system.
dad | How do trees get on the internet? | They log in. | trees/tree internet | You "log in" to a website, and a log is a piece of a tree.
dad | Why did the computer go to the doctor? | Because it had a virus. | computer doctor | A virus makes people sick and is also malware that infects computers.
dad | Why did the computer go to the dentist? | Because it had Bluetooth. | computer dentist | Bluetooth is a wireless technology, and a blue tooth sounds like a dental problem.
dad | Why was the computer tired when it got home? | It had a hard drive. | computer tired home | A "hard drive" stores data, and also sounds like a tough trip home.
dad | Why did the smartphone need glasses? | It lost all its contacts. | smartphone/phone glasses | Contacts are saved phone numbers and also contact lenses.
dad | What's a computer's favorite snack? | Microchips. | computer favorite/favourite snack | Microchips are computer parts, and chips are a snack.
dad | What do you call a boomerang that won't come back? | A stick. | boomerang back | Without its one trick, a boomerang is just a stick.
dad | What's the difference between a hippo and a zippo? | One is really heavy, the other is a little lighter. | hippo zippo | "Lighter" means less heavy, and a Zippo is a cigarette lighter.
dad | What do you get when you cross a snowman and a vampire? | Frostbite. | snowman vampire | Frostbite is an injury from cold; a snowman is frosty and a vampire bites.
dad | Where do boats go when they're sick? | To the dock. | boats/boat sick | "Dock" (where boats park) sounds like "doc" (doctor).
dad | Why can't you hear a pterodactyl go to the bathroom? | Because the P is silent. | pterodactyl bathroom | The P in "pterodactyl" is silent, and "pee" means to urinate.
dad | What's a pirate's favorite letter? | You'd think it's R, but it's the C. | pirate letter | Pirates say "arr" (R), but they love the sea, which sounds like the letter C.
dad | What kind of shoes do ninjas wear? | Sneakers. | shoes ninjas/ninja | Sneakers are shoes, and ninjas sneak.
dad | Why are fish so smart? | Because they live in schools. | fish smart | A group of fish is called a school.
dad | What do you call a factory that makes okay products? | A satisfactory. | factory okay/ok products | "Satisfactory" means okay, and it ends in "factory".
dad | What do lawyers wear to court? | Lawsuits. | lawyers/lawyer wear court | A lawsuit is a legal case, and lawyers wear suits.
dad | Did you hear about the claustrophobic astronaut? | He just needed a little space. | claustrophobic astronaut | "Needing space" means wanting room to breathe, and astronauts go to space.
dad | Spring is here! | I got so excited I wet my plants. | spring excited plants | "Wet my plants" sounds like "wet my pants".
dad | Why did the stadium get hot after the game? | All of the fans left. | stadium hot | Fans are supporters and also machines that cool you down.
dad | Why do seagulls fly over the sea? | Because if they flew over the bay, they'd be bagels. | seagulls/seagull sea | "Bay" + "gulls" sounds like "bagels".
dad | What do you call a man with a rubber toe? | Roberto. | rubber toe | "Roberto" (a name) sounds like "rubber toe".
dad | Why don't ants get sick? | Because they have tiny ant-bodies. | ants sick | "Ant-bodies" sounds like "antibodies", which fight illness.
dad | What do you call a group of musical whales? | An orca-stra. | musical whales | "Orca-stra" sounds like "orchestra", and orcas are whales.
dad | What did the left eye say to the right eye? | Between you and me, something smells. | left eye right | "Between you and me" means "privately", and between two eyes is literally the nose.
dad | What do you call a fish wearing a bowtie? | Sofishticated. | fish bowtie/tie | "Sofishticated" blends "sophisticated" (classy) and "fish".
dad | What do you call a pile of cats? | A meowntain. | pile cats | "Meowntain" blends "meow" and "mountain".
dad | Why do ducks have feathers? | To cover their butt quacks. | ducks/duck feathers | "Butt quacks" sounds like "butt cracks", and ducks quack.
dad | Why did the ghost go to the bar? | For the boos. | ghost bar | "Boos" (what ghosts say) sounds like "booze".
dad | What do you call a lazy kangaroo? | A pouch potato. | lazy kangaroo | "Pouch potato" sounds like "couch potato", and kangaroos have pouches.
dad | Why did Mozart get rid of his chickens? | Because they kept saying "Bach, Bach, Bach." | mozart chickens/chicken | A chicken's "bawk" sounds like Bach, another composer.
dad | What did the janitor say when he jumped out of the closet? | Supplies! | janitor closet | "Supplies" sounds like "surprise", and a janitor's closet is full of supplies.
dad | What's the best thing about Switzerland? | I don't know, but the flag is a big plus. | best switzerland | "A big plus" means a big advantage, and the Swiss flag is a big plus sign.
dad | Why don't some couples go to the gym? | Because some relationships don't work out. | couples gym | "Work out" means succeed and also exercise.
dad | I asked my dog what two minus two is. | He said nothing. | dog two minus | Two minus two is zero ("nothing"), and a dog also says nothing.
dad | I thought about going on an all-almond diet. | But that's just nuts. | almond diet | "Nuts" means crazy, and almonds are nuts.
dad | How do you catch a unique rabbit? | Unique up on it. | catch unique rabbit | "Unique up" sounds like "you sneak up".
dad | How do you catch a tame rabbit? | Tame way. | catch tame rabbit | "Tame way" sounds like "the same way" (you sneak up on it).
dad | I told my wife she should embrace her mistakes. | She gave me a hug. | embrace mistakes | "Embrace" means accept and also hug; she hugged him, the mistake.
pun | I bought shoes from a drug dealer. I don't know what he laced them with, | but I've been tripping all day. | shoes drug dealer | Laces are in shoes and "laced" means drugged; "tripping" is stumbling and being high.
pun | I'm reading a horror story in braille. | Something bad is about to happen, I can feel it. | horror story braille | "I can feel it" means a sense of dread, and braille is literally read by touch.
anti | What's brown and sticky? | A stick. | brown sticky | You expect something gross, but the answer is literal: a stick is brown and "stick-y".
anti | What's red and bad for your teeth? | A brick. | red bad teeth | You expect candy, but a brick is red and very bad for your teeth if thrown.
anti | What's the difference between a duck? | One of its legs is both the same. | difference between duck | The setup is broken (a difference needs two things), and the answer is equally meaningless; the nonsense is the joke.
absurd | How do you put an elephant in a fridge? | Open the door, put the elephant in, close the door. | elephant fridge/refrigerator | A silly premise answered with dead-serious, simple steps.
absurd | How do you put a giraffe in a fridge? | Open the door, take out the elephant, put in the giraffe, close the door. | giraffe fridge/refrigerator | A callback to the elephant joke: the elephant is still in there, so it has to come out first.
absurd | Why did the elephant paint its toenails red? | So it could hide in the cherry tree. | elephant toenails/nails | A huge elephant believing red toenails would make it pass for cherries.
absurd | What's red and smells like blue paint? | Red paint. | red smells blue paint | The obvious answer, with the odd logic that paint smells like paint whatever its color.
absurd | Two muffins are in an oven. One says, "Wow, it's hot in here." | The other says, "Holy cow, a talking muffin!" | muffins/muffin oven | The second muffin is shocked a muffin can talk, while talking itself.
absurd | Two fish are in a tank. One says to the other: | "Do you know how to drive this thing?" | fish tank | A tank is a fish tank and also an army vehicle you drive.
absurd | What's orange and sounds like a parrot? | A carrot. | orange parrot | "Carrot" rhymes with "parrot" and is orange; the riddle is only about the rhyme.
absurd | How many surrealists does it take to change a light bulb? | A fish. | surrealists/surrealist light/lightbulb | Surrealist art is famously illogical, so the answer makes no sense on purpose.
absurd | What do you call a fish with no eyes? | A fsh. | fish no eyes | Take the "i"s (eyes) out of "fish" and you get "fsh".
lightbulb | How many programmers does it take to change a light bulb? | None, that's a hardware problem. | programmers/programmer light/lightbulb | Programmers fix software; a light bulb is hardware, so it's "not their problem".
lightbulb | How many psychiatrists does it take to change a light bulb? | Just one, but the light bulb has to really want to change. | psychiatrists/psychiatrist/therapists/therapist light/lightbulb | "Change" means replacing a bulb and also a person changing, which only works if they want to.
programmer | Why do programmers prefer dark mode? | Because light attracts bugs. | programmers/programmer/developers dark mode | Light attracts insects (bugs), and bugs are also software errors.
programmer | Why did the programmer quit his job? | Because he didn't get arrays. | programmer/developer quit job | "Arrays" (a data structure) sounds like "a raise" (more pay).
programmer | There are 10 types of people in the world: | those who understand binary and those who don't. | 10 types people | "10" in binary is two, so there are two types of people.
programmer | A SQL query walks into a bar, walks up to two tables and asks: | "Can I join you?" | sql query bar | In databases a "join" combines tables; it's also asking to sit with someone.
programmer | I would tell you a UDP joke, | but you might not get it. | udp joke | UDP is a network protocol that doesn't promise delivery, so you might not "get" (receive) it.
programmer | Why do Java developers wear glasses? | Because they don't C#. | java developers/developer/programmers glasses | "C#" (a rival language, said "C sharp") sounds like "see sharp".
programmer | Why did the developer go broke? | Because he used up all his cache. | developer/programmer broke | "Cache" (computer memory) sounds like "cash" (money).
programmer | How do you comfort a JavaScript bug? | You console it. | comfort javascript bug | "Console" means to comfort, and console.log is how you debug JavaScript.
programmer | Why do programmers always mix up Halloween and Christmas? | Because Oct 31 == Dec 25. | programmers/programmer halloween christmas | 31 in octal (base 8) equals 25 in decimal, so "Oct 31" equals "Dec 25".
programmer | A programmer's partner says: "Get a loaf of bread. If they have eggs, get a dozen." | He comes back with 12 loaves of bread. | programmer loaf bread eggs dozen | Read like code, "if they have eggs" changes how many loaves to buy, not whether to buy eggs.
programmer | Debugging is like being the detective in a crime movie | where you're also the murderer. | debugging detective | You hunt the bug like a detective, but you wrote the bug yourself.
programmer | Why was the JavaScript developer sad? | Because he didn't Node how to Express himself. | javascript developer sad | "Node" sounds like "know", and Node and Express are JavaScript tools.
ai | Why did the AI go to therapy? | It had too many unresolved issues from its training. | ai/robot/chatbot therapy/therapist | Issues are emotional baggage and also bug reports; an AI is shaped by its training the way people are by their past.
ai | Why was the neural network so calm? | It had a lot of deep learning. | neural network calm | "Deep learning" is the AI method and also sounds like deep wisdom that keeps you calm.
ai | Why did the robot go on vacation? | It needed to recharge its batteries. | robot vacation/holiday | "Recharge your batteries" means rest, and robots literally recharge.
science | I'd tell you a chemistry joke, | but I know I wouldn't get a reaction. | chemistry joke | A "reaction" is a laugh and also a chemical reaction.
science | A neutron walks into a bar and asks how much for a drink. | The bartender says, "For you, no charge." | neutron bar | Neutrons have no electric charge, and "no charge" also means free.
science | What did the photon say when asked if it had luggage? | "No, I'm traveling light." | photon luggage | "Traveling light" means with little luggage, and a photon is light.
science | A Higgs boson walks into a church. The priest says, "We don't allow Higgs bosons in here." | The Higgs boson says, "But without me, how can you have mass?" | higgs boson church | The Higgs boson gives particles mass, and Mass is also a church service.
science | Never trust a math teacher who uses graph paper. | They're always plotting something. | teacher graph paper | "Plotting" means scheming and also drawing points on a graph.
math | Why was six afraid of seven? | Because seven eight nine. | six/6 afraid/scared seven/7 | "Seven eight nine" sounds like "seven ate nine".
math | Parallel lines have so much in common. | It's a shame they'll never meet. | parallel lines | Parallel lines never meet by definition, like a sad romance.
math | What do you call a number that can't keep still? | A roamin' numeral. | number still | "Roamin' numeral" sounds like "Roman numeral", and roaming means wandering around.
math | Why is the obtuse triangle always upset? | Because it's never right. | obtuse triangle | An obtuse triangle has no right angle, and "never right" also means always wrong.
oneliner | I told my doctor I broke my arm in two places. | He told me to stop going to those places. | broke arm two places | "Two places" means two spots on the bone, but the doctor reads it as two locations.
oneliner | I used to be addicted to soap, | but I'm clean now. | addicted soap | "Clean" means free of addiction, and soap makes you clean.
oneliner | I'm on a seafood diet. | I see food and I eat it. | seafood diet | "Seafood" sounds like "see food".
oneliner | My wife told me to stop impersonating a flamingo. | I had to put my foot down. | impersonating flamingo | "Put my foot down" means to be firm, and flamingos stand on one leg.
oneliner | I have a stepladder. | My real ladder left when I was a kid. | stepladder | "Step-" as in a step-parent: the stepladder replaced the real ladder that walked out.
dry | My parents raised me as an only child, | which really annoyed my younger brother. | only child brother | An "only child" can't have a brother, so the parents just ignored him.
dry | I have a lot of jokes about unemployed people, | but none of them work. | jokes unemployed | "None of them work" means the jokes fail, and unemployed people have no work.
dry | I'm so good at sleeping, | I can do it with my eyes closed. | good sleeping eyes | Said like a brag about a skill, but everyone sleeps with their eyes closed.
dark | I want to die peacefully in my sleep like my grandfather, | not screaming in terror like the passengers in his car. | die peacefully sleep grandfather | Misdirection: you picture grandpa asleep in bed, then learn he fell asleep while driving.
dark | Graveyards are so popular. | People are dying to get in. | graveyards/graveyard/cemetery/cemeteries dying | "Dying to get in" means very eager, and you literally have to die to get into a graveyard.
dark | Dark humor is like food. | Not everyone gets it. | dark humor/humour food | "Gets it" means understands the joke and also gets food at all (some people go hungry).
dark | What's worse than finding a worm in your apple? | Finding half a worm. | worse worm apple | If half a worm is left, you already ate the other half.
dark | The doctor gave me one year to live, so I shot him. | The judge gave me 15 years. Problem solved. | doctor year live judge | The prison sentence "gives" him more years, as if that solved the diagnosis.
dark | I was digging in the garden and found a chest full of gold coins. I was about to run inside to tell my wife, | then I remembered why I was digging in the garden. | digging garden gold | The twist reveals he was burying his wife in the garden.
dark | What's the last thing that goes through a fly's mind when it hits a windshield? | Its butt. | fly mind windshield/windscreen | "Goes through your mind" means a thought, but on impact the fly's rear end goes through its head.
dark | My grandfather has the heart of a lion | and a lifetime ban from the zoo. | grandfather heart lion | "Heart of a lion" means brave, but here he literally took a lion's heart, hence the zoo ban.
dark | Why did the man fall into the well? | Because he couldn't see that well. | man fall well | "Well" is a water hole and also "properly" (he couldn't see properly).
dark | I'm not saying I hate you, | but I would unplug your life support to charge my phone. | hate unplug life support | The polite opening is followed by an extreme, cold way of showing it.
dark | They say every group of friends has someone capable of murder. I always suspected it was Dave, | so I killed him before he could hurt anyone. | friends murder suspected | The narrator removes the "murderer" by becoming the murderer.
dark | My wife and I decided we don't want children. | If anybody does, we can drop them off tomorrow. | decided want children | Misdirection: "we don't want children" sounds like a plan not to have any, then reveals they have them and want to give them away.
dark | I read that someone gets hit by a car every twenty minutes. | That poor guy. | someone hit car every minutes | "Someone" means a different person each time, but the punchline reads it as one very unlucky guy.
bar | A horse walks into a bar. The bartender asks: | "Why the long face?" | horse bar | "Why the long face?" means "why so sad", and horses literally have long faces.
bar | A skeleton walks into a bar and says: | "Give me a beer and a mop." | skeleton bar | A skeleton has no body to hold the drink, so the beer would spill straight through it.
bar | A man walks into a bar. | Ouch. It was an iron bar. | man walks bar | "Bar" means a pub and also a metal pole; he walked into the pole.
knock | Lettuce | Lettuce in, it's cold out here! | lettuce | "Lettuce in" sounds like "let us in".
knock | Boo | Don't cry, it's just a joke! | boo | "Boo who?" sounds like "boo-hoo" (crying).
knock | Orange | Orange you glad I didn't say banana? | orange | "Orange you" sounds like "aren't you".
knock | Interrupting cow | Moo! | interrupting cow | The interrupting cow interrupts your "Interrupting cow who?" with "Moo!" before you can finish.
knock | Tank | You're welcome! | tank | "Tank who?" sounds like "thank you", so the answer is "you're welcome".
knock | Olive | Olive you and I don't care who knows it! | olive | "Olive you" sounds like "I love you".
knock | Atch | Bless you! | atch | "Atch who?" sounds like a sneeze ("achoo"), so you say "bless you".
knock | Cow says | No, a cow says moo! | cow says | "Cow says who?" gets it wrong: cows say moo, owls say who.
knock | Wooden shoe | Wooden shoe like to hear another joke? | wooden shoe | "Wooden shoe" sounds like "wouldn't you".
knock | Hawaii | I'm fine, Hawaii you? | hawaii | "Hawaii you" sounds like "how are you".
knock | Nobel | Nobel, that's why I knocked! | nobel | "Nobel" sounds like "no bell" (no doorbell, so they knocked).
knock | Ice cream | Ice cream if you don't let me in! | ice cream | "Ice cream" sounds like "I scream".
knock | Harry | Harry up, it's cold out here! | harry | "Harry up" sounds like "hurry up".
knock | Cash | No thanks, I'll have the peanuts. | cash | "Cash who?" sounds like "cashew", a nut, so they'd rather have peanuts.
knock | Figs | Figs the doorbell, it's broken! | figs | "Figs" sounds like "fix".
knock | Water | Water you doing in my house? | water | "Water you" sounds like "what are you".
knock | Dwayne | Dwayne the bathtub, I'm drowning! | dwayne | "Dwayne" sounds like "drain".
knock | Alpaca | Alpaca the suitcase, you load the car! | alpaca | "Alpaca" sounds like "I'll pack a".
knock | Kanga | No, kangaroo! | kanga | "Kanga who?" sounds like the start of "kangaroo", so they correct you.
knock | Candice | Candice door open, or what? | candice | "Candice" sounds like "can this".
knock | Justin | Justin time for dinner! | justin | "Justin" sounds like "just in".
knock | Broken pencil | Never mind, it's pointless. | broken pencil | A broken pencil has no point, so the joke is "pointless".
knock | Race condition | Who's there? | race condition | A programmer joke: in a race condition things happen in the wrong order, so the punchline arrives before the question.
knock | Ya | Wow, I didn't know you were a cowboy! | ya | "Ya who?" sounds like "Yahoo!", a cowboy's whoop.
knock | Woo | Don't get so excited, it's just a joke. | woo | "Woo who?" sounds like "woo-hoo!", a happy shout.
knock | Iva | Iva sore hand from knocking! | iva | "Iva" sounds like "I've a".
knock | Dishes | Dishes the police, open up! | dishes | "Dishes" sounds like "this is".
knock | Honeydew | Honeydew you want to hear another joke? | honeydew | "Honeydew" sounds like "honey, do".
knock | Ketchup | Ketchup with me and I'll tell you! | ketchup | "Ketchup" sounds like "catch up".
knock | Mikey | Mikey doesn't fit in the keyhole! | mikey | "Mikey" sounds like "my key".
knock | Owls say | Yes, they do! | owls say | "Owls say who?" is exactly what owls say, so the answer is just "yes, they do".
knock | Who | Is there an owl in here? | who | "Who who?" sounds like an owl hooting.
knock | Leaf | Leaf me alone! | leaf | "Leaf" sounds like "leave".
knock | Wanda | Wanda hang out with me? | wanda | "Wanda" sounds like "want to".
knock | Howl | Howl you know unless you open the door? | howl | "Howl" sounds like "how will".
knock | Spell | W. H. O. | spell | "Spell who?" is read as an order to spell the word "who".
knock | Cargo | Car go beep beep! | cargo | "Cargo" sounds like "car go".
dad | What do you call a bear in the rain? | A drizzly bear. | bear rain | "Drizzly" (light rain) sounds like "grizzly".
dad | How does a vampire start a letter? | "Tomb it may concern." | vampire letter | "Tomb" sounds like "to whom", the start of a formal letter.
dad | Why don't melons get married? | Because they cantaloupe. | melons/melon married/marry | "Cantaloupe" (a melon) sounds like "can't elope".
dad | Why did the gym close down? | It just didn't work out. | gym close/closed | "Work out" means to succeed and also to exercise.
dad | Why are skeletons so calm? | Because nothing gets under their skin. | skeletons/skeleton calm | "Gets under your skin" means annoys you, and skeletons have no skin.
dad | What did the duck say when it bought lipstick? | "Put it on my bill." | duck lipstick | A duck's beak is a bill, and "put it on my bill" means charge it to my account.
dad | What do you call a cow during an earthquake? | A milkshake. | cow earthquake | A cow that shakes makes a milk-shake.
dad | What did the big flower say to the little flower? | "Hi, bud!" | big flower little | A bud is a young flower and "bud" also means buddy.
dad | How do you make a hot dog stand? | Steal its chair. | hot dog stand | A "hot dog stand" is a food stall, read here as making a hot dog stand up.
dad | Why couldn't the pony sing? | Because it was a little hoarse. | pony sing | "Hoarse" (a rough voice) sounds like "horse".
dad | What do you call a sad strawberry? | A blueberry. | sad strawberry | "Blue" also means sad.
dad | Why did the cow cross the road? | To get to the udder side. | cow cross road | "Udder" (a cow's milk gland) sounds like "other".
dad | Why did the picture go to jail? | Because it was framed. | picture jail | "Framed" means put in a frame and also falsely accused.
dad | Why did the belt get arrested? | For holding up a pair of pants. | belt arrested | "Holding up" means keeping something up and also robbing.
dad | What do you call an elephant that doesn't matter? | An irrelephant. | elephant matter | "Irrelephant" blends "irrelevant" and "elephant".
dad | Why did the kid throw the clock out of the window? | He wanted to see time fly. | clock window | "Time flies" means time passes fast, taken literally.
dad | Why did the student eat his homework? | Because the teacher said it was a piece of cake. | student eat homework | "A piece of cake" means easy, taken literally.
dad | Why are chemists great at solving problems? | They have all the solutions. | chemists/chemist problems | "Solutions" are answers and also chemical mixtures.
dad | What did one plate say to the other? | Dinner is on me. | plate say other | "Dinner is on me" means I'm paying, and a plate literally has dinner on it.
dad | Why did the scarecrow become a motivational speaker? | He was outstanding in his field. | scarecrow motivational | The scarecrow pun again: excellent at his job, and literally standing in a field.
anti | What did the farmer say when he lost his tractor? | "Where's my tractor?" | farmer lost tractor | An anti-joke: just the obvious, literal line.
anti | What's black and white and red all over? | A sunburned penguin. | black white red all over | The old riddle's answer is "a newspaper" (read all over); this one is literal instead.
absurd | Why don't you ever see elephants hiding in trees? | Because they're really good at it. | elephants hiding trees | Absurd logic: you never see them because they hide so well.
absurd | What's brown and sounds like a bell? | Dung! | brown sounds bell | Dung (manure) is brown, and "dung" is also the sound of a bell.
absurd | Why do fish live in salt water? | Because pepper makes them sneeze. | fish salt water | Absurd logic: salt and pepper go together, and pepper makes you sneeze.
dark | What do you call a dog with no legs? | It doesn't matter, it won't come anyway. | dog no legs | The name doesn't matter, because a dog with no legs can't come when called.
dark | My friend told me to make myself at home. | So I threw him out. I hate having visitors. | make myself at home | "Make yourself at home" is a polite welcome, taken to its literal extreme.
dark | Why don't cannibals eat clowns? | Because they taste funny. | cannibals clowns | "Taste funny" means taste odd, and clowns are funny.
dark | I wasn't close to my father when he died. | Which is lucky, because he stepped on a landmine. | close father died | "Close" means emotionally close, then turns out to mean physically near.
dry | My boss told me to have a good day. | So I went home. | boss good day | "Have a good day" is a polite goodbye, read as an instruction: a good day is one away from work.
dry | Light travels faster than sound. | That's why some people seem bright until they speak. | light faster sound | "Bright" means shining and also smart.
dry | The early bird might get the worm, | but the second mouse gets the cheese. | early bird second mouse | The first mouse sets off the trap; the second one eats in peace.
dry | I'm not lazy. | I'm on energy-saving mode. | lazy energy-saving/saving | Laziness described in the language of gadgets.
oneliner | I told my therapist about my fear of elevators. | I'm taking steps to avoid them. | therapist elevators | "Taking steps" means taking action and also using the stairs.
programmer | Why do programmers hate nature? | It has too many bugs. | programmers/programmer nature | Bugs are insects and also software errors.
programmer | A programmer puts two glasses on the nightstand before bed: | one full of water in case he gets thirsty, and one empty in case he doesn't. | programmer glasses nightstand | Programmer logic: handling every case, even the one that needs nothing.
ai | How many AI models does it take to change a light bulb? | Just one, but it will confidently tell you it changed three. | ai/models light/lightbulb | A dig at AI overconfidence and making things up ("hallucinating").
ai | Why did the chatbot go to school? | To improve its training data. | chatbot/bot school | School is training for people; AIs are shaped by their training data.
pickup | Are you a parking ticket? | Because you've got "fine" written all over you. | parking ticket | "Fine" is the penalty on a parking ticket and also means good-looking.
pickup | Is your name Google? | Because you have everything I've been searching for. | name google | Google is a search engine, and "searching for" also means looking for the right person.
pickup | Are you made of copper and tellurium? | Because you're Cu-Te. | copper tellurium | Cu (copper) and Te (tellurium) spell "CuTe".
pickup | Are you Wi-Fi? | Because I'm feeling a connection. | wi-fi/wifi feeling connection | A Wi-Fi connection and a romantic connection.
pickup | Are you a magician? | Because whenever I look at you, everyone else disappears. | magician disappears | Magicians make things disappear; here everyone else fades away.
pickup | If you were a vegetable, | you'd be a cute-cumber. | vegetable cute-cumber/cucumber | "Cute-cumber" blends "cute" and "cucumber".
pickup | Are you a camera? | Because every time I look at you, I smile. | camera smile | Cameras make you smile for the photo.
riddle | What has keys but can't open locks? | A piano. | keys cant/cannot open locks | A piano has keys, but not the kind that open locks.
riddle | What has to be broken before you can use it? | An egg. | broken before use | You have to break an egg before you can cook with it.
riddle | What gets wetter the more it dries? | A towel. | wetter more dries | A towel gets wetter as it dries you.
riddle | What has hands but can't clap? | A clock. | hands cant/cannot clap | A clock has hands, but they only point.
riddle | What has a neck but no head? | A bottle. | neck no head | The narrow top of a bottle is called its neck.
riddle | What can you catch but not throw? | A cold. | catch not/cant throw | You "catch" a cold, but you can't throw one.
riddle | What goes up but never comes down? | Your age. | goes up never comes down | Your age only goes up.
riddle | What has many teeth but can't bite? | A comb. | many teeth cant/cannot bite | A comb's teeth are for hair, not biting.
riddle | What is full of holes but still holds water? | A sponge. | full holes holds water | A sponge is full of holes but soaks up water.
riddle | The more you take, the more you leave behind. What are they? | Footsteps. | more take leave behind | Every step you take leaves a footprint behind.
riddle | What has one eye but can't see? | A needle. | one eye cant/cannot see | The hole in a needle is called its eye.
riddle | What belongs to you, but other people use it more than you do? | Your name. | belongs other people use | Other people say your name far more often than you do.
riddle | What has a head and a tail but no body? | A coin. | head tail no body | Heads and tails are the two sides of a coin.
riddle | I'm tall when I'm young and short when I'm old. What am I? | A candle. | tall young short old | A candle burns down as it gets older.
riddle | What month has 28 days? | All of them. | month 28/twenty-eight days | Every month has at least 28 days; you expect February.
riddle | What can travel around the world while staying in a corner? | A stamp. | travel world staying corner | A stamp sits in the corner of an envelope that travels the world.
riddle | What has legs but doesn't walk? | A table. | legs doesnt/cant walk | A table has legs but stays put.
riddle | Forward I'm heavy, backward I'm not. What am I? | A ton. | forward heavy backward | "Ton" (very heavy) spelled backward is "not".
riddle | What word is spelled wrong in every dictionary? | "Wrong." | word spelled wrong dictionary | The word "wrong" is spelled W-R-O-N-G in every dictionary.
riddle | What has words but never speaks? | A book. | has words never speaks | A book is full of words but silent.
riddle | What gets bigger the more you take away? | A hole. | bigger more take away | Digging takes dirt away and makes a hole bigger.
riddle | What can fill a room but takes up no space? | Light. | fill room no space | Light fills a room but takes up no room itself.
riddle | What building has the most stories? | A library. | building most stories | "Stories" are the floors of a building and also tales in books.
riddle | What kind of band never plays music? | A rubber band. | band never plays music | "Band" means a music group and also a rubber band.
riddle | Where does today come before yesterday? | In the dictionary. | today before yesterday | In alphabetical order, "today" comes before "yesterday".
riddle | What has cities but no houses, forests but no trees, and water but no fish? | A map. | cities houses forests trees | A map shows cities, forests and water without the real things.
anti@id | Kenapa ayam menyeberang jalan? | Biar sampai ke seberang. | ayam menyeberang/nyebrang jalan | The classic anti-joke ("Why did the chicken cross the road?"): just the plain reason.
dad@id | Kenapa matahari tenggelam? | Karena nggak bisa berenang. | matahari tenggelam | "Tenggelam" means both "to set" (the sun going down) and "to sink, drown", so the sun "drowned" because it can't swim.
dad@id | Ikan apa yang bisa terbang? | Lele-lawar. | ikan terbang | "Lele" is a catfish and "kelelawar" is a bat: a "lele-lawar" is a catfish that flies.
dad@id | Kenapa zombie kalau nyerang selalu bareng-bareng? | Karena kalau sendirian namanya zomblo. | zombie/zombi sendirian/bareng/barengan | "Zomblo" blends "zombie" and "jomblo" (single, alone).
dad@id | Sayur apa yang bisa nyanyi? | Kol-play. | sayur nyanyi | "Kol" (cabbage) plus "play" sounds like the band Coldplay.
dad@id | Kenapa Superman bajunya ada huruf S? | Karena kalau M kekecilan. | superman huruf | The S on his chest is read as a clothing size: an M (medium) would be too small.
pickup@id | Bapak kamu maling, ya? | Soalnya kamu sudah mencuri hatiku. | bapak maling | A gombal (cheesy pickup line): your dad must be a thief, because you stole my heart.
pickup@id | Tahu nggak bedanya kamu sama jam? | Kalau jam muternya di angka, kalau kamu muter-muter di pikiranku. | bedanya jam | A gombal: a clock goes round its numbers, you go round and round in my mind.
riddle@id | Apa yang punya kaki tapi nggak bisa jalan? | Meja. | punya kaki jalan | A table has legs ("kaki") but can't walk.
riddle@id | Apa yang makin diisi makin ringan? | Balon. | makin diisi ringan | A balloon gets lighter (it floats) the more you fill it.
anti@es | ¿Por qué el pollo cruzó la carretera? | Para llegar al otro lado. | pollo cruzo carretera/calle | The classic anti-joke: the plain, obvious reason instead of a twist.
dad@es | ¿Qué le dijo un pez a otro pez? | Nada. | dijo pez otro | "Nada" means both "nothing" and "(it) swims".
dad@es | ¿Cuál es el colmo de un electricista? | Que su mujer se llame Luz y sus hijos le sigan la corriente. | colmo electricista | "Luz" is a woman's name and means "light"; "seguir la corriente" means humoring someone, and "corriente" is electric current.
dad@es | ¿Qué le dijo el número 1 al número 10? | Para ser como yo, tienes que ser sincero. | numero 1/uno 10/diez | "Sincero" (sincere) sounds like "sin cero" (without a zero): take the 0 off 10 and you get 1.
absurd@es | Van dos por la calle... | ...y se cae el del medio. | van dos medio | Absurd: with only two people, there is no one in the middle.
dad@es | ¿Qué hace una abeja en el gimnasio? | ¡Zum-ba! | abeja gimnasio | Zumba is a dance workout, and "zum" is the buzz of a bee.
riddle@es | Oro parece, plata no es. ¿Qué es? | El plátano. | oro parece plata | A classic adivinanza: "plata no es" sounds like "plátano" (banana), and a banana looks like gold.
riddle@es | Blanco por dentro, verde por fuera. Si quieres que te lo diga, espera. | La pera. | blanco dentro verde fuera | The answer hides in the riddle: "es-pera" contains "pera" (pear).
anti@pt | Por que a galinha atravessou a rua? | Para chegar do outro lado. | galinha atravessou rua/estrada | The classic anti-joke.
dad@pt | O que o pato disse para a pata? | Vem quá! | pato pata | "Vem quá" sounds like "vem cá" (come here) said with a duck's quack.
dad@pt | Por que o jacaré tirou o jacarezinho da escola? | Porque ele réptil de ano. | jacare escola | "Réptil de ano" sounds like "repetiu de ano" (failed the school year), and an alligator is a reptile.
dad@pt | É pavê ou pacumê? | Pacumê, claro! | pave pacume/pacome | "Pavê" (a dessert) sounds like "pra ver" (to look at), so "pacumê" means "pra comer" (to eat): the Christmas uncle's favorite dad joke.
riddle@pt | O que é, o que é? Cai em pé e corre deitado. | A chuva. | cai pe corre deitado | Rain falls "standing up" (straight down) and runs "lying down" along the ground.
riddle@pt | O que é, o que é? Tem dentes mas não morde. | O pente. | tem dentes morde | A comb has teeth but doesn't bite.
anti@fr | Pourquoi le poulet a-t-il traversé la route ? | Pour aller de l'autre côté. | poulet traverse route | The classic anti-joke.
dad@fr | Pourquoi les plongeurs plongent-ils toujours en arrière et jamais en avant ? | Parce que sinon ils tombent dans le bateau. | plongeurs arriere | Literal logic: divers sit on the edge of the boat, so falling forward lands them in it.
dad@fr | Monsieur et Madame Térieur ont deux fils. Comment s'appellent-ils ? | Alain et Alex. | terieur fils | "Alain Térieur" sounds like "à l'intérieur" (inside) and "Alex Térieur" like "à l'extérieur" (outside).
anti@fr | Qu'est-ce qui est jaune et qui attend ? | Jonathan. | jaune attend | "Jaune attend" (yellow, waiting) sounds like the name Jonathan.
dad@fr | Que dit un oignon quand il se cogne ? | Aïe ! | oignon cogne | "Aïe" (ouch) sounds like "ail" (garlic), the onion's cousin.
dark@fr | C'est l'histoire d'un pingouin qui respirait par les fesses. | Un jour, il s'est assis et il est mort. | pingouin respirait/respire fesses | Absurd logic taken to its dark end: if you breathe through your bottom, sitting down is fatal.
ai@fr | Comment on dit ChatGPT en français ? | Chat, j'ai pété. | chatgpt francais | Said the French way, "ChatGPT" (chat-gé-pé-té) sounds like "chat, j'ai pété" ("cat, I farted").
riddle@fr | Qu'est-ce qui a des dents mais ne mord jamais ? | Un peigne. | dents mord jamais | A comb has teeth but never bites.
dark@de | Treffen sich zwei Jäger. | Beide tot. | treffen jager | "Sich treffen" means "to meet", but "treffen" also means "to hit a target": the two hunters shot each other.
dad@de | Was ist grün und klopft an die Tür? | Ein Klopfsalat. | grun klopft tur | "Klopfsalat" (knock-salad) sounds like "Kopfsalat" (lettuce), which is green.
dad@de | Was macht ein Pirat am Computer? | Er drückt die Enter-Taste. | pirat computer | Pirates "entern" (board) ships, and the Enter key sounds like it.
dad@de | Was ist orange und läuft durch den Wald? | Eine Wanderine. | orange wald | "Wanderine" blends "wandern" (to hike) and "Mandarine" (tangerine).
bar@de | Kommt ein Pferd in die Bar. Fragt der Barkeeper: | "Warum so ein langes Gesicht?" | pferd bar | The horse-walks-into-a-bar joke: a "long face" means sad, and horses have long faces.
riddle@de | Was hat Zähne, kann aber nicht beißen? | Ein Kamm. | zahne beissen | A comb has teeth but can't bite.
anti@it | Perché il pollo ha attraversato la strada? | Per andare dall'altra parte. | pollo attraversato strada | The classic anti-joke.
dad@it | Qual è il colmo per un elettricista? | Non essere al corrente. | colmo elettricista | "Essere al corrente" means "to be informed", and "corrente" is also electric current.
riddle@it | Cosa ha i denti ma non morde? | Il pettine. | denti non morde | A comb has teeth but doesn't bite.
dark@ru | Штирлиц выстрелил в упор. | Упор упал. | штирлиц упор | "В упор" means "point-blank", but the joke reads "Упор" as the name of someone who then fell.
dad@ru | Штирлиц долго смотрел в одну точку. Потом в другую. | И тут Штирлиц догадался: «Двоеточие!» | штирлиц точку другую | "Точка" is a point to stare at and also a dot: one dot, then another, makes a colon ("двоеточие").
riddle@ru | Сто одёжек и все без застёжек. | Капуста. | одежек застежек | A cabbage has a hundred "coats" (leaves) and none of them has buttons.
riddle@ru | Зимой и летом одним цветом. | Ёлка. | зимой летом цветом | A fir tree stays the same color in winter and summer.
dad@ja | 布団が | 吹っ飛んだ | 布団 | A dajare (Japanese dad joke): "futon ga futtonda", the futon blew away; futon and futtonda sound alike.
dad@ja | アルミ缶の上に | あるミカン | アルミ缶 | A dajare: "arumikan" (aluminum can) sounds like "aru mikan" (there is a mandarin orange).
dad@ja | イルカは | いるか？ | イルカ | A dajare: "iruka" means dolphin and "iru ka?" means "is it here?".
dad@ja | 猫が | 寝転んだ | 猫が | A dajare: "neko ga nekoronda", the cat lay down; neko and nekoronda sound alike.
riddle@ja | パンはパンでも食べられないパンはなーんだ？ | フライパン | 食べられない パン | A nazonazo: "pan" is bread, but a frying pan (furaipan) is a pan you can't eat.
riddle@ja | 上は大水、下は大火事、なーんだ？ | お風呂 | 大水 大火事 | An old riddle: water above, fire below: a traditional bath heated from underneath.
dad@ko | 왕이 넘어지면? | 킹콩 | 왕이 넘어지 | An ajae gag (Korean dad joke): king (킹) plus "kong" (콩, the sound of a thud) makes King Kong.
dad@ko | 세상에서 가장 가난한 왕은? | 최저임금 | 가난한 왕 | "임금" means both "king" and "wage", so the poorest king is the minimum wage (최저임금).
dad@ko | 추장보다 높은 사람은? | 고추장 | 추장보다 높은 | "고" sounds like "high", so a higher chief (추장) is 고추장, red pepper paste.
dad@ko | 바나나가 웃으면? | 바나나킥 | 바나나가 웃으면 | "킥킥" is giggling, and Banana Kick (바나나킥) is a Korean snack.
riddle@ko | 세상에서 가장 뜨거운 바다는? | 열바다 | 뜨거운 바다 | "열바다" (a sea of heat) sounds like "열받아" (getting mad).
dry@zh | 为什么企鹅只有肚子是白的？ | 因为手短，洗澡只能洗到肚子。 | 企鹅 肚子 | A cold joke (冷笑话): the silly literal reason is that its arms are too short to wash anything but its belly.
riddle@zh | 小明的爸爸有三个儿子，老大叫大毛，老二叫二毛，老三叫什么？ | 小明。 | 小明 三个儿子 | Misdirection: the pattern suggests "三毛", but the third son is Xiao Ming himself.
dad@zh | 什么动物最容易摔倒？ | 狐狸，因为它很狡猾（脚滑）。 | 动物 摔倒 | "狡猾" (jiǎohuá, cunning) sounds like "脚滑" (jiǎo huá, slippery feet).
dad@zh | 鱿鱼求渔夫别烤它，渔夫说：好，那我考考你。 | 鱿鱼说：你考吧你考吧！然后就被烤了。 | 鱿鱼 烤 | "考" (kǎo, to test) and "烤" (kǎo, to roast) sound the same: "go ahead and test me" became "go ahead and roast me".
riddle@zh | 什么东西越洗越脏？ | 水。 | 越洗越脏 | The more you wash with water, the dirtier the water gets.
riddle@zh | 什么书在书店里买不到？ | 秘书。 | 书店 买不到 | "秘书" (secretary) ends in "书" (book), but you can't buy one in a bookstore.
`;

// Words jokes about a subject usually twist (for making a new joke about it).
export const PUN_BANK = `
cookie: crummy, dough, chip, batch, baked | doctor: patient, operation, check-up, feel, ill | skeleton: no body, guts, humerus (humorous), spineless, bone
cow: moo, udder (other), herd (heard), steak (stake), dairy, beef | bee: buzz, honey, sting, hive, be, comb | fish: school, scale, fin, sole (soul), reel (real), bait, net
chicken: other side, poultry, fowl (foul), egg, peck, cluck | egg: crack, yolk (joke), shell, scramble, eggs-actly, hatch | cat: purr-fect, paws (pause), claws (clause), feline (feeling), litter, meow
dog: bark, paws, ruff (rough), fetch, collar, bone, sit | bear: bare, paws, grizzly, hug | pig: hog, oink, pork, bacon, ham, swine | horse: hay (hey), neigh (nay), mane (main), stable, hoarse
duck: quack, bill, down, fowl (foul), waddle | snake: hiss, scale, rattle, python | bird: tweet, beak, wing, nest, flock, toucan (two can) | owl: who, hoot, wise, night
frog: hop, croak, toad (towed), ribbit, leap | elephant: trunk, memory, tusk, peanut, ivory | dinosaur: -saurus, extinct, roar, fossil | ghost: boo, sheet, spirit, haunt, see-through, boo-tiful
vampire: bite, blood, fangs, count, coffin, stake (steak) | zombie: brains, dead, undead, rot, grave | mummy: wrapped, unwind, tomb, pharaoh (fair) | pirate: arr, sea (C), booty, plank, hook, patch
music: note, scale, key, sharp, flat, bass (base), treble (trouble), rest, beat, chord (cord), decompose | math: problem, solve, divide, add up, angle, right, sum (some), pi (pie), count on, odd
computer: byte (bite), bug, crash, Windows, mouse, chip, cache (cash), web, log in, virus, hardware | programmer: bug, arrays (a raise), Java, Python, debug, loop, class, null, commit, branch
AI: neural, deep learning, model, training, prompt, token, hallucinate, artificial, intelligence | teacher: class, grade, test, homework, lesson, principal (principle), detention, pupil
bread: dough (money), rise, loaf, knead (need), bun, roll, crust, yeast (least) | pasta: impasta, past a, cannoli (can only), penne (penny), al dente | pizza: slice, crust, cheesy, topping, piece of
coffee: mug, brew, grounds, espresso (express-o), latte (lot), bean, perk | tea: tee, steep, brew, leaf (leave), spill the tea | cheese: grate (great), gouda (good), brie, nacho (not your), cheesy, feta
fruit: peel (feel), orange (aren't you), grape (great), pear (pair), date, berry (bury), lime (time), plum | vegetable: lettuce (let us), peas (peace), beet (beat), corn (corny), turnip (turn up), leek (leak), squash
weather: thunder, rain (reign), storm, foggy, cloudy, forecast, mist (missed) | space: planet (plan it), star, orbit, atmosphere, eclipse, moon, astronaut, launch, comet | light: light (not heavy), bright, bulb, shade, watt (what)
electricity: current, charge, shocking, watt (what), ohm (home), positive, negative, outlet | car: tire (tired), wheel, brake (break), exhaust, drive, park | bicycle: two tired, wheel, chain, pedal (peddle), spoke
gym: work out, weight (wait), press, lift, abs | lawyer: suit, case, brief, trial, appeal (a peel), court | police: arrest (a rest), case, fine, sentence, cell, bars
time: hands, tick, second, watch, waist (waste), time flies | calendar: days are numbered, date, month, march, may | tree: log, leaf (leave), bark, branch, root, wood (would), pine, sap
garden: grow, seed, root, plant, weed, mint, bloom, wet my plants (pants) | ocean: wave, tide, current, sea (see), shore (sure), sand, salty, beach | king: rule, ruler, crown, reign (rain), throne (thrown)
witch: which, spell, broom, cauldron, hex | atom: make up, matter, charge, positive, element, react, bond | chemistry: reaction, solution, element, bond, mole, argon (are gone)
physics: gravity, mass, force, energy, light, matter, relativity | football: goal, kick, pitch, net, score, foul (fowl), penalty | golf: hole in one, tee (tea), club, par, fore (four), course, drive, green
tennis: racket, love, serve, court, net, ace | money: bank, change, cash (cache), cents (sense), bill, check, interest, broke, loan (lone) | job: fired, laid off, work, raise, career
phone: call, ring, text, cell, signal, battery, charge | art: draw, paint, brush, sketchy, canvas, easel, framed | book: novel, chapter, page, cover, spine, plot, put down, bookworm
writer: write (right), pen, plot, sentence, period | food: fried, toast, roast, grill, butter (better), jam, sauce (source) | death: grave, dying to, the other side, dead tired, kick the bucket, expire
game: level up, respawn, lag, boss, save point, game over, controller | internet: web, surf, stream, browse, cookie, link, net, viral | movie: scene, cut, take, roll, star, sequel, plot
robot: bolts, nuts, wired, charge, program, circuit, android | holiday: present (gift / now), wrap, merry (marry), sleigh (slay), elf | love: heart, date, match, crush, spark, chemistry
farm: field, plow, hay (hey), harvest, crop, barn, herd (heard) | sleep: rest, nap, dream, bed, pillow talk, snooze | phone: call, ring, text, cell, signal, battery, charge, contacts
`;
