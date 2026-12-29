// The names of chess openings, for the board, the game review (Book moves) and what the chat's model is told: small
// models name them wrongly ("Ruy Lopez" for 1.e4 e5 2.Nf3 Nf6). One line each: the moves, then the name most books use.
// Every line is checked against the rules (scripts/checks/chess-openings.test.mjs). A game that reaches the same position
// in another order has the same name (openingAt).
// Two lines are left out on purpose, because older checks count on it: 1.a3 alone (it has its name from Black's answer
// on), and the Italian Game that ends at 4.c3 (it has its name from 4...Nf6 on).
import { START_FEN, parseFen, legalMoves, makeMove, sqName } from './rules.js';

const LINES = `
e4|King's Pawn Opening
e4 a5|Corn Stalk Defense
e4 a6|St. George Defense
e4 a6 d4 b5|St. George Defense, Main Line
e4 b6|Owen's Defense
e4 b6 d4 Bb7|Owen's Defense, Main Line
e4 f5|Duras Gambit
e4 f6|Barnes Defense
e4 g5|Borg Defense
e4 h5|Goldsmith Defense
e4 h6|Carr Defense
e4 Na6|Lemming Defense
e4 e5|King's Pawn Game
e4 e5 a3|Mengarini's Opening
e4 e5 c3|Lopez Opening
e4 e5 d3|Leonardis Variation
e4 e5 Bb5|Portuguese Opening
e4 e5 Ne2|Alapin's Opening
e4 e5 Ke2|Bongcloud Attack
e4 e5 Qf3|Napoleon Attack
e4 e5 Qh5|Wayward Queen Attack
e4 e5 Qh5 Nc6 Bc4|Wayward Queen Attack, Scholar's Mate Threat
e4 e5 Bc4|Bishop's Opening
e4 e5 Bc4 Bc5|Bishop's Opening, Boi Variation
e4 e5 Bc4 Nc6|Bishop's Opening
e4 e5 Bc4 Nf6|Bishop's Opening, Berlin Defense
e4 e5 Bc4 Nf6 d3|Bishop's Opening, Berlin Defense
e4 e5 Bc4 Nf6 d4|Bishop's Opening, Ponziani Gambit
e4 e5 Bc4 Nf6 Nf3 Nxe4 Nc3|Bishop's Opening, Boden-Kieseritzky Gambit
e4 e5 Bc4 f5|Bishop's Opening, Calabrese Countergambit
e4 e5 d4|Center Game
e4 e5 d4 exd4|Center Game
e4 e5 d4 exd4 Qxd4|Center Game Accepted
e4 e5 d4 exd4 Qxd4 Nc6 Qe3|Center Game, Paulsen Attack
e4 e5 d4 exd4 c3|Danish Gambit
e4 e5 d4 exd4 c3 dxc3 Bc4|Danish Gambit Accepted
e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2|Danish Gambit Accepted, Main Line
e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 d5|Danish Gambit, Schlechter Defense
e4 e5 d4 exd4 c3 d5|Danish Gambit Declined, Sørensen Defense
e4 e5 Nc3|Vienna Game
e4 e5 Nc3 Bc5|Vienna Game, Anderssen Defense
e4 e5 Nc3 Nc6|Vienna Game, Max Lange Defense
e4 e5 Nc3 Nc6 Bc4|Vienna Game, Max Lange Defense
e4 e5 Nc3 Nc6 f4|Vienna Gambit
e4 e5 Nc3 Nc6 f4 exf4 d4|Vienna Gambit, Steinitz Gambit
e4 e5 Nc3 Nc6 f4 exf4 Nf3 g5 h4 g4 Ng5|Vienna Gambit, Hamppe-Allgaier Gambit
e4 e5 Nc3 Nf6|Vienna Game, Falkbeer Variation
e4 e5 Nc3 Nf6 Bc4|Vienna Game, Stanley Variation
e4 e5 Nc3 Nf6 Bc4 Nxe4 Qh5|Vienna Game, Frankenstein-Dracula Variation
e4 e5 Nc3 Nf6 f4|Vienna Gambit
e4 e5 Nc3 Nf6 f4 d5|Vienna Gambit, Main Line
e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4|Vienna Gambit, Main Line
e4 e5 Nc3 Nf6 f4 exf4 e5 Ng8|Vienna Gambit Accepted
e4 e5 Nc3 Nf6 g3|Vienna Game, Mieses Variation
e4 e5 f4|King's Gambit
e4 e5 f4 Bc5|King's Gambit Declined, Classical Variation
e4 e5 f4 d5|King's Gambit Declined, Falkbeer Countergambit
e4 e5 f4 d5 exd5 e4|King's Gambit Declined, Falkbeer Countergambit
e4 e5 f4 d5 exd5 c6|King's Gambit Declined, Nimzowitsch-Marshall Countergambit
e4 e5 f4 Qh4|King's Gambit Declined, Keene's Defense
e4 e5 f4 exf4|King's Gambit Accepted
e4 e5 f4 exf4 Bc4|King's Gambit Accepted, Bishop's Gambit
e4 e5 f4 exf4 Bc4 Qh4 Kf1 b5|King's Gambit Accepted, Bryan Countergambit
e4 e5 f4 exf4 Nc3|King's Gambit Accepted, Mason-Keres Gambit
e4 e5 f4 exf4 Nf3|King's Gambit Accepted, King's Knight's Gambit
e4 e5 f4 exf4 Nf3 d5|King's Gambit Accepted, Modern Defense
e4 e5 f4 exf4 Nf3 d6|King's Gambit Accepted, Fischer Defense
e4 e5 f4 exf4 Nf3 h6|King's Gambit Accepted, Becker Defense
e4 e5 f4 exf4 Nf3 Be7|King's Gambit Accepted, Cunningham Defense
e4 e5 f4 exf4 Nf3 Nf6|King's Gambit Accepted, Schallopp Defense
e4 e5 f4 exf4 Nf3 g5|King's Gambit Accepted, Classical Variation
e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5|King's Gambit Accepted, Kieseritzky Gambit
e4 e5 f4 exf4 Nf3 g5 h4 g4 Ng5|King's Gambit Accepted, Allgaier Gambit
e4 e5 f4 exf4 Nf3 g5 Bc4 g4 O-O|King's Gambit Accepted, Muzio Gambit
e4 e5 f4 exf4 Nf3 g5 Bc4 Bg7|King's Gambit Accepted, Philidor Gambit
e4 e5 Nf3|King's Knight Opening
e4 e5 Nf3 f6|Damiano Defense
e4 e5 Nf3 f6 Nxe5|Damiano Defense, Damiano Gambit
e4 e5 Nf3 f5|Latvian Gambit
e4 e5 Nf3 f5 Nxe5 Qf6|Latvian Gambit Accepted
e4 e5 Nf3 d5|Elephant Gambit
e4 e5 Nf3 d5 exd5 e4|Elephant Gambit, Paulsen Countergambit
e4 e5 Nf3 Qe7|Gunderam Defense
e4 e5 Nf3 Qf6|Greco Defense
e4 e5 Nf3 d6|Philidor Defense
e4 e5 Nf3 d6 d4|Philidor Defense
e4 e5 Nf3 d6 d4 exd4|Philidor Defense, Exchange Variation
e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 g6|Philidor Defense, Larsen Variation
e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7|Philidor Defense, Antoshin Variation
e4 e5 Nf3 d6 d4 Nd7|Philidor Defense, Hanham Variation
e4 e5 Nf3 d6 d4 Nf6|Philidor Defense, Nimzowitsch Variation
e4 e5 Nf3 d6 d4 f5|Philidor Defense, Philidor Countergambit
e4 e5 Nf3 d6 d4 Bg4|Philidor Defense
e4 e5 Nf3 d6 Bc4|Philidor Defense
e4 e5 Nf3 d6 Bc4 f5|Philidor Defense, López Countergambit
e4 e5 Nf3 Nf6|Petrov's Defense
e4 e5 Nf3 Nf6 Nc3|Petrov's Defense, Three Knights Game
e4 e5 Nf3 Nf6 Bc4|Petrov's Defense, Italian Variation
e4 e5 Nf3 Nf6 d4|Petrov's Defense, Modern Attack
e4 e5 Nf3 Nf6 Nxe5|Petrov's Defense, Classical Variation
e4 e5 Nf3 Nf6 Nxe5 Nc6|Petrov's Defense, Stafford Gambit
e4 e5 Nf3 Nf6 Nxe5 Nxe4|Petrov's Defense, Damiano Variation
e4 e5 Nf3 Nf6 Nxe5 d6 Nxf7|Petrov's Defense, Cochrane Gambit
e4 e5 Nf3 Nf6 Nxe5 d6 Nc4|Petrov's Defense, Paulsen Attack
e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4|Petrov's Defense, Classical Variation
e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5|Petrov's Defense, Classical Attack
e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 Nc3|Petrov's Defense, Nimzowitsch Attack
e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 Qe2|Petrov's Defense, Lasker Attack
e4 e5 Nf3 Nc6|King's Knight Opening, Normal Variation
e4 e5 Nf3 Nc6 c3|Ponziani Opening
e4 e5 Nf3 Nc6 c3 d5|Ponziani Opening, Leonhardt Variation
e4 e5 Nf3 Nc6 c3 Nf6|Ponziani Opening, Jaenisch Counterattack
e4 e5 Nf3 Nc6 c3 f5|Ponziani Opening, Ponziani Countergambit
e4 e5 Nf3 Nc6 Be2|Tayler Opening
e4 e5 Nf3 Nc6 g3|Konstantinopolsky Opening
e4 e5 Nf3 Nc6 Nxe5|Irish Gambit
e4 e5 Nf3 Nc6 Nc3|Three Knights Game
e4 e5 Nf3 Nc6 Nc3 g6|Three Knights Game, Steinitz Defense
e4 e5 Nf3 Nc6 Nc3 Nf6|Four Knights Game
e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5|Four Knights Game, Spanish Variation
e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4|Four Knights Game, Double Spanish
e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Nd4|Four Knights Game, Rubinstein Countergambit
e4 e5 Nf3 Nc6 Nc3 Nf6 Bc4|Four Knights Game, Italian Variation
e4 e5 Nf3 Nc6 Nc3 Nf6 d4|Four Knights Game, Scotch Variation
e4 e5 Nf3 Nc6 Nc3 Nf6 d4 Bb4|Four Knights Game, Krause Variation
e4 e5 Nf3 Nc6 Nc3 Nf6 d4 exd4 Nd5|Four Knights Game, Belgrade Gambit
e4 e5 Nf3 Nc6 Nc3 Nf6 d4 exd4 Nxd4 Bb4|Scotch Four Knights Game, Main Line
e4 e5 Nf3 Nc6 Nc3 Nf6 g3|Four Knights Game, Glek System
e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5|Four Knights Game, Halloween Gambit
e4 e5 Nf3 Nc6 d4|Scotch Game
e4 e5 Nf3 Nc6 d4 exd4|Scotch Game
e4 e5 Nf3 Nc6 d4 exd4 c3|Scotch Game, Göring Gambit
e4 e5 Nf3 Nc6 d4 exd4 Bc4|Scotch Gambit
e4 e5 Nf3 Nc6 d4 exd4 Bc4 Bc5|Scotch Gambit, London Defense
e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6|Scotch Gambit, Dubois Réti Defense
e4 e5 Nf3 Nc6 d4 exd4 Nxd4|Scotch Game
e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5|Scotch Game, Classical Variation
e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Nb3|Scotch Game, Potter Variation
e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6|Scotch Game, Classical Variation
e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6|Scotch Game, Schmidt Variation
e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5|Scotch Game, Mieses Variation
e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Qh4|Scotch Game, Steinitz Variation
e4 e5 Nf3 Nc6 Bc4|Italian Game
e4 e5 Nf3 Nc6 Bc4 Be7|Italian Game, Hungarian Defense
e4 e5 Nf3 Nc6 Bc4 d6|Italian Game, Paris Defense
e4 e5 Nf3 Nc6 Bc4 f5|Italian Game, Rousseau Gambit
e4 e5 Nf3 Nc6 Bc4 g6|Italian Game, Fianchetto Defense
e4 e5 Nf3 Nc6 Bc4 h6|Italian Game, Anti-Fried Liver Defense
e4 e5 Nf3 Nc6 Bc4 Nd4|Italian Game, Blackburne-Shilling Gambit
e4 e5 Nf3 Nc6 Bc4 Bc5|Italian Game, Giuoco Piano
e4 e5 Nf3 Nc6 Bc4 Bc5 b4|Evans Gambit
e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bb6|Evans Gambit Declined
e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4|Evans Gambit Accepted
e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5|Evans Gambit, Main Line
e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Bc5|Evans Gambit, McDonnell Defense
e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Be7|Evans Gambit, Anderssen Defense
e4 e5 Nf3 Nc6 Bc4 Bc5 Bxf7|Italian Game, Jerome Gambit
e4 e5 Nf3 Nc6 Bc4 Bc5 O-O|Italian Game, Giuoco Piano
e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d4|Italian Gambit
e4 e5 Nf3 Nc6 Bc4 Bc5 d3|Italian Game, Giuoco Pianissimo
e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6|Italian Game, Giuoco Pianissimo
e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 Nc3|Italian Game, Giuoco Pianissimo, Italian Four Knights
e4 e5 Nf3 Nc6 Bc4 Bc5 Nc3 Nf6 d3 d6 Bg5|Italian Game, Canal Variation
e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6|Italian Game, Classical Variation
e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3|Italian Game, Giuoco Pianissimo
e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 b4|Italian Game, Bird's Attack
e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4|Italian Game, Center Attack
e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 e5|Italian Game, Center Attack
e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4 Nc3|Italian Game, Greco Gambit
e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4 Bd2|Italian Game, Center Attack
e4 e5 Nf3 Nc6 Bc4 Nf6|Two Knights Defense
e4 e5 Nf3 Nc6 Bc4 Nf6 d3|Two Knights Defense, Modern Bishop's Opening
e4 e5 Nf3 Nc6 Bc4 Nf6 d4|Two Knights Defense, Open Variation
e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O Bc5 e5|Max Lange Attack
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5|Two Knights Defense, Knight Attack
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5|Two Knights Defense, Traxler Counterattack
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Nxe4|Two Knights Defense, Ponziani-Steinitz Gambit
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5|Two Knights Defense, Knight Attack
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7|Two Knights Defense, Fried Liver Attack
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 d4|Two Knights Defense, Lolli Attack
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 b5|Two Knights Defense, Ulvestad Variation
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nd4|Two Knights Defense, Fritz Variation
e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5|Two Knights Defense, Polerio Defense
e4 e5 Nf3 Nc6 Bb5|Ruy Lopez (Spanish Game)
e4 e5 Nf3 Nc6 Bb5 Bc5|Ruy Lopez, Classical Defense
e4 e5 Nf3 Nc6 Bb5 Nd4|Ruy Lopez, Bird's Defense
e4 e5 Nf3 Nc6 Bb5 Nge7|Ruy Lopez, Cozio Defense
e4 e5 Nf3 Nc6 Bb5 d6|Ruy Lopez, Steinitz Defense
e4 e5 Nf3 Nc6 Bb5 f5|Ruy Lopez, Schliemann Defense
e4 e5 Nf3 Nc6 Bb5 g6|Ruy Lopez, Fianchetto Defense
e4 e5 Nf3 Nc6 Bb5 g5|Ruy Lopez, Brentano Gambit
e4 e5 Nf3 Nc6 Bb5 Nf6|Ruy Lopez, Berlin Defense
e4 e5 Nf3 Nc6 Bb5 Nf6 d3|Ruy Lopez, Berlin Defense, Anti-Berlin
e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4|Ruy Lopez, Open Berlin Defense
e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8 Kxd8|Ruy Lopez, Berlin Defense, Berlin Wall
e4 e5 Nf3 Nc6 Bb5 a6|Ruy Lopez, Morphy Defense
e4 e5 Nf3 Nc6 Bb5 a6 Bxc6|Ruy Lopez, Exchange Variation
e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O|Ruy Lopez, Exchange Variation, Normal Variation
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6|Ruy Lopez, Modern Steinitz Defense
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 Bxc6 bxc6 d4|Ruy Lopez, Modern Steinitz Defense
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4|Ruy Lopez, Noah's Ark Trap
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 f5|Ruy Lopez, Schliemann Defense Deferred
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 b5 Bb3 Na5|Ruy Lopez, Norwegian Variation
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6|Ruy Lopez, Morphy Defense
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 d3|Ruy Lopez, Anderssen Variation
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 Qe2|Ruy Lopez, Wormald Attack
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O|Ruy Lopez, Closed Defense
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4|Ruy Lopez, Open Variation
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4 d4 b5 Bb3 d5 dxe5 Be6|Ruy Lopez, Open Variation, Main Line
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Bc5|Ruy Lopez, Møller Defense
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O b5 Bb3 Bb7|Ruy Lopez, Arkhangelsk Variation
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7|Ruy Lopez, Closed Defense
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Qe2|Ruy Lopez, Worrall Attack
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6|Ruy Lopez, Closed Defense
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5|Ruy Lopez, Marshall Attack
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O a4|Ruy Lopez, Anti-Marshall
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O h3|Ruy Lopez, Anti-Marshall
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3|Ruy Lopez, Closed Defense, Main Line
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5|Ruy Lopez, Chigorin Variation
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8|Ruy Lopez, Breyer Variation
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Bb7|Ruy Lopez, Flohr-Zaitsev System
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 h6|Ruy Lopez, Smyslov Variation
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nd7|Ruy Lopez, Karpov Variation
e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O d4|Ruy Lopez, Bogoljubow Variation
e4 c5|Sicilian Defense
e4 c5 a3|Sicilian Defense, Mengarini Variation
e4 c5 b3|Sicilian Defense, Snyder Variation
e4 c5 b4|Sicilian Defense, Wing Gambit
e4 c5 b4 cxb4 a3|Sicilian Defense, Wing Gambit, Marshall Variation
e4 c5 c3|Sicilian Defense, Alapin Variation
e4 c5 c3 d5|Sicilian Defense, Alapin Variation, Barmen Defense
e4 c5 c3 Nf6|Sicilian Defense, Alapin Variation
e4 c5 c3 Nf6 e5 Nd5|Sicilian Defense, Alapin Variation
e4 c5 c4|Sicilian Defense, Staunton-Cochrane Variation
e4 c5 d3|Sicilian Defense, King's Indian Attack
e4 c5 d4|Smith-Morra Gambit
e4 c5 d4 cxd4 c3|Smith-Morra Gambit
e4 c5 d4 cxd4 c3 dxc3 Nxc3|Smith-Morra Gambit Accepted
e4 c5 d4 cxd4 c3 Nf6|Smith-Morra Gambit Declined, Alapin Formation
e4 c5 d4 cxd4 c3 d3|Smith-Morra Gambit Declined, Push Variation
e4 c5 d4 cxd4 Qxd4|Sicilian Defense, Center Variation
e4 c5 d4 cxd4 Nf3|Sicilian Defense, Morphy Gambit
e4 c5 f4|Sicilian Defense, McDonnell Attack
e4 c5 f4 d5|Sicilian Defense, McDonnell Attack, Tal Gambit
e4 c5 g3|Sicilian Defense, Lasker-Dunne Attack
e4 c5 Bc4|Sicilian Defense, Bowdler Attack
e4 c5 Ne2|Sicilian Defense, Keres Variation
e4 c5 Na3|Sicilian Defense, Mongoose Variation
e4 c5 Nc3|Closed Sicilian
e4 c5 Nc3 Nc6|Closed Sicilian, Traditional Line
e4 c5 Nc3 Nc6 f4|Sicilian Defense, Grand Prix Attack
e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bc4|Sicilian Defense, Grand Prix Attack
e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bb5|Sicilian Defense, Grand Prix Attack
e4 c5 Nc3 Nc6 g3|Closed Sicilian, Fianchetto Variation
e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6|Closed Sicilian, Fianchetto Variation
e4 c5 Nc3 Nc6 Bb5|Sicilian Defense, Tiviakov Variation
e4 c5 Nf3|Sicilian Defense, Open Lines
e4 c5 Nf3 a6|Sicilian Defense, O'Kelly Variation
e4 c5 Nf3 b6|Sicilian Defense, Katalymov Variation
e4 c5 Nf3 g6|Sicilian Defense, Hyperaccelerated Dragon
e4 c5 Nf3 Nf6|Sicilian Defense, Nimzowitsch Variation
e4 c5 Nf3 Qc7|Sicilian Defense, Quinteros Variation
e4 c5 Nf3 e6|Sicilian Defense, French Variation
e4 c5 Nf3 e6 d3|Sicilian Defense, King's Indian Attack
e4 c5 Nf3 e6 c3|Sicilian Defense, Delayed Alapin Variation
e4 c5 Nf3 e6 b3|Sicilian Defense, Westerinen Attack
e4 c5 Nf3 e6 d4 cxd4 Nxd4|Sicilian Defense, French Variation, Open
e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6|Sicilian Defense, Kan Variation
e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3|Sicilian Defense, Kan Variation, Modern Variation
e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 c4|Sicilian Defense, Kan Variation, Maróczy Bind
e4 c5 Nf3 e6 d4 cxd4 Nxd4 Bc5|Sicilian Defense, Basman-Sale Variation
e4 c5 Nf3 e6 d4 cxd4 Nxd4 Qb6|Sicilian Defense, Kveinis Variation
e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6|Sicilian Defense, Taimanov Variation
e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nb5|Sicilian Defense, Taimanov Variation, Szén Variation
e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7|Sicilian Defense, Paulsen Variation, Bastrikov Variation
e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 a6|Sicilian Defense, Taimanov Variation, Normal Variation
e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nf6 Nc3 Bb4|Sicilian Defense, Pin Variation
e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6|Sicilian Defense, Four Knights Variation
e4 c5 Nf3 Nc6|Sicilian Defense, Old Sicilian
e4 c5 Nf3 Nc6 c3|Sicilian Defense, Delayed Alapin Variation
e4 c5 Nf3 Nc6 Bb5|Sicilian Defense, Rossolimo Variation
e4 c5 Nf3 Nc6 Bb5 g6|Sicilian Defense, Rossolimo Variation, Fianchetto Variation
e4 c5 Nf3 Nc6 Bb5 e6|Sicilian Defense, Rossolimo Variation
e4 c5 Nf3 Nc6 Bb5 d6|Sicilian Defense, Rossolimo Variation
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4|Sicilian Defense, Open
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6|Sicilian Defense, Accelerated Dragon
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4|Sicilian Defense, Accelerated Dragon, Maróczy Bind
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4|Sicilian Defense, Accelerated Dragon, Modern Bc4 Variation
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e5|Sicilian Defense, Löwenthal Variation
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e5 Nb5 d6|Sicilian Defense, Kalashnikov Variation
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Qb6|Sicilian Defense, Godiva Variation
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5|Sicilian Defense, Sveshnikov Variation
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5|Sicilian Defense, Sveshnikov Variation, Chelyabinsk Variation
e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Nd5|Sicilian Defense, Sveshnikov Variation, Nd5 Line
e4 c5 Nf3 d6|Sicilian Defense, Modern Variations
e4 c5 Nf3 d6 c3|Sicilian Defense, Delayed Alapin Variation
e4 c5 Nf3 d6 Bb5|Sicilian Defense, Moscow Variation
e4 c5 Nf3 d6 Bb5 Bd7|Sicilian Defense, Moscow Variation, Main Line
e4 c5 Nf3 d6 Bb5 Nd7|Sicilian Defense, Moscow Variation
e4 c5 Nf3 d6 d4 cxd4 Qxd4|Sicilian Defense, Chekhover Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4|Sicilian Defense, Open
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 f3|Sicilian Defense, Prins Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6|Sicilian Defense, Classical Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5|Sicilian Defense, Richter-Rauzer Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bc4|Sicilian Defense, Sozin Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Be2 e5|Sicilian Defense, Boleslavsky Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6|Sicilian Defense, Scheveningen Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 g4|Sicilian Defense, Scheveningen Variation, Keres Attack
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 Be3|Sicilian Defense, Scheveningen Variation, English Attack
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Bd7|Sicilian Defense, Kupreichik Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6|Sicilian Defense, Dragon Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be2|Sicilian Defense, Dragon Variation, Classical Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 f4|Sicilian Defense, Dragon Variation, Levenfish Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3|Sicilian Defense, Dragon Variation, Yugoslav Attack
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6|Sicilian Defense, Najdorf Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3|Sicilian Defense, Najdorf Variation, English Attack
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2|Sicilian Defense, Najdorf Variation, Opocensky Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bc4|Sicilian Defense, Najdorf Variation, Lipnitsky Attack
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 f4|Sicilian Defense, Najdorf Variation, Amsterdam Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 h3|Sicilian Defense, Najdorf Variation, Adams Attack
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 g3|Sicilian Defense, Najdorf Variation, Zagreb Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5|Sicilian Defense, Najdorf Variation, Main Line
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Qb6|Sicilian Defense, Najdorf Variation, Poisoned Pawn Variation
e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 b5|Sicilian Defense, Najdorf Variation, Polugaevsky Variation
e4 e6|French Defense
e4 e6 b3|French Defense, Réti Variation
e4 e6 d3|French Defense, King's Indian Attack
e4 e6 f4|French Defense, La Bourdonnais Variation
e4 e6 Nf3|French Defense, Knight Variation
e4 e6 Nc3 d5 Nf3|French Defense, Two Knights Variation
e4 e6 Qe2|French Defense, Chigorin Variation
e4 e6 e5|French Defense, Steinitz Attack
e4 e6 d4|French Defense, Normal Variation
e4 e6 d4 d5|French Defense, Normal Variation
e4 e6 d4 d5 exd5|French Defense, Exchange Variation
e4 e6 d4 d5 exd5 exd5 c4|French Defense, Monte Carlo Variation
e4 e6 d4 d5 e5|French Defense, Advance Variation
e4 e6 d4 d5 e5 c5|French Defense, Advance Variation
e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6|French Defense, Advance Variation, Paulsen Attack
e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Bd7|French Defense, Advance Variation, Euwe Variation
e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Bd3|French Defense, Advance Variation, Milner-Barry Gambit
e4 e6 d4 d5 Bd3|French Defense, Schlechter Variation
e4 e6 d4 d5 Be3|French Defense, Alapin Gambit
e4 e6 d4 d5 Nd2|French Defense, Tarrasch Variation
e4 e6 d4 d5 Nd2 c5|French Defense, Tarrasch Variation, Open System
e4 e6 d4 d5 Nd2 Nf6|French Defense, Tarrasch Variation, Closed Variation
e4 e6 d4 d5 Nd2 Nc6|French Defense, Tarrasch Variation, Guimard Defense
e4 e6 d4 d5 Nc3|French Defense, Paulsen Variation
e4 e6 d4 d5 Nc3 dxe4|French Defense, Rubinstein Variation
e4 e6 d4 d5 Nc3 Nc6|French Defense, Hecht-Reefschläger Variation
e4 e6 d4 d5 Nc3 Nf6|French Defense, Classical Variation
e4 e6 d4 d5 Nc3 Nf6 e5|French Defense, Steinitz Variation
e4 e6 d4 d5 Nc3 Nf6 Bg5|French Defense, Classical Variation
e4 e6 d4 d5 Nc3 Nf6 Bg5 dxe4|French Defense, Burn Variation
e4 e6 d4 d5 Nc3 Nf6 Bg5 Bb4|French Defense, McCutcheon Variation
e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 h4|French Defense, Alekhine-Chatard Attack
e4 e6 d4 d5 Nc3 Bb4|French Defense, Winawer Variation
e4 e6 d4 d5 Nc3 Bb4 exd5|French Defense, Winawer Variation, Delayed Exchange Variation
e4 e6 d4 d5 Nc3 Bb4 e5|French Defense, Winawer Variation, Advance Variation
e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3 bxc3 Ne7 Qg4|French Defense, Winawer Variation, Poisoned Pawn Variation
e4 c6|Caro-Kann Defense
e4 c6 c4|Caro-Kann Defense, Accelerated Panov Attack
e4 c6 d3|Caro-Kann Defense, Breyer Variation
e4 c6 Bc4|Caro-Kann Defense, Hillbilly Attack
e4 c6 Nc3 d5 Nf3|Caro-Kann Defense, Two Knights Attack
e4 c6 Nf3|Caro-Kann Defense
e4 c6 Nf3 d5 exd5 cxd5 Ne5|Caro-Kann Defense, Apocalypse Attack
e4 c6 d4 d5|Caro-Kann Defense
e4 c6 d4 d5 f3|Caro-Kann Defense, Maróczy Variation
e4 c6 d4 d5 e5|Caro-Kann Defense, Advance Variation
e4 c6 d4 d5 e5 c5|Caro-Kann Defense, Advance Variation, Botvinnik-Carls Defense
e4 c6 d4 d5 e5 Bf5|Caro-Kann Defense, Advance Variation
e4 c6 d4 d5 e5 Bf5 Nf3|Caro-Kann Defense, Advance Variation, Short Variation
e4 c6 d4 d5 e5 Bf5 h4|Caro-Kann Defense, Advance Variation, Tal Variation
e4 c6 d4 d5 e5 Bf5 g4|Caro-Kann Defense, Advance Variation, Bayonet Attack
e4 c6 d4 d5 exd5 cxd5|Caro-Kann Defense, Exchange Variation
e4 c6 d4 d5 exd5 cxd5 Bd3|Caro-Kann Defense, Exchange Variation, Rubinstein Variation
e4 c6 d4 d5 exd5 cxd5 c4|Caro-Kann Defense, Panov Attack
e4 c6 d4 d5 Nd2|Caro-Kann Defense, Modern Variation
e4 c6 d4 d5 Nc3|Caro-Kann Defense, Main Line
e4 c6 d4 d5 Nc3 g6|Caro-Kann Defense, Gurgenidze System
e4 c6 d4 d5 Nc3 dxe4 Nxe4|Caro-Kann Defense, Main Line
e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5|Caro-Kann Defense, Classical Variation
e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4|Caro-Kann Defense, Classical Variation, Main Line
e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7|Caro-Kann Defense, Karpov Variation
e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6|Caro-Kann Defense, Tartakower Variation
e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Nxf6 exf6|Caro-Kann Defense, Tartakower Variation
e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Nxf6 gxf6|Caro-Kann Defense, Bronstein-Larsen Variation
e4 c6 d4 d5 Nc3 dxe4 f3|Caro-Kann Defense, Rasa-Studier Gambit
e4 d5|Scandinavian Defense
e4 d5 d4|Blackmar-Diemer Gambit
e4 d5 e5|Scandinavian Defense, Advance Variation
e4 d5 Nf3|Tennison Gambit
e4 d5 exd5 Qxd5|Scandinavian Defense, Mieses-Kotroc Variation
e4 d5 exd5 Qxd5 Nc3 Qa5|Scandinavian Defense, Main Line
e4 d5 exd5 Qxd5 Nc3 Qd6|Scandinavian Defense, Gubinsky-Melts Defense
e4 d5 exd5 Qxd5 Nc3 Qd8|Scandinavian Defense, Valencian Variation
e4 d5 exd5 Nf6|Scandinavian Defense, Modern Variation
e4 d5 exd5 c6|Scandinavian Defense, Blackburne Gambit
e4 d5 exd5 Nf6 c4 c6|Scandinavian Defense, Panov Transfer
e4 d5 exd5 Nf6 c4 e6|Scandinavian Defense, Icelandic Gambit
e4 d5 exd5 Nf6 d4 Bg4|Scandinavian Defense, Portuguese Gambit
e4 d5 exd5 Nf6 d4 Nxd5|Scandinavian Defense, Modern Variation
e4 d6|Pirc Defense
e4 d6 d4 Nf6|Pirc Defense
e4 d6 d4 e5|Rat Defense, Center Pawn Defense
e4 d6 d4 Nf6 Nc3 c6|Czech Defense
e4 d6 d4 Nf6 Nc3 e5|Lion Defense
e4 d6 d4 Nf6 Nc3 g6|Pirc Defense
e4 d6 d4 Nf6 Nc3 g6 f4|Pirc Defense, Austrian Attack
e4 d6 d4 Nf6 Nc3 g6 Nf3|Pirc Defense, Classical Variation
e4 d6 d4 Nf6 Nc3 g6 Be3|Pirc Defense, 150 Attack
e4 d6 d4 Nf6 Nc3 g6 Bg5|Pirc Defense, Byrne Variation
e4 d6 d4 Nf6 Nc3 g6 Bc4|Pirc Defense, Kholmov System
e4 d6 d4 Nf6 Nc3 g6 g3|Pirc Defense, Sveshnikov System
e4 g6|Modern Defense
e4 g6 d4 Bg7|Modern Defense
e4 g6 d4 Bg7 Nc3|Modern Defense, Standard Line
e4 g6 d4 Bg7 Nc3 d6|Modern Defense, Standard Defense
e4 g6 d4 Bg7 c4|Modern Defense, Averbakh System
e4 g6 d4 Bg7 f4|Modern Defense, Three Pawns Attack
e4 g6 d4 Bg7 Nc3 d6 f4|Modern Defense, Pseudo-Austrian Attack
e4 Nf6|Alekhine's Defense
e4 Nf6 Nc3|Alekhine's Defense, Scandinavian Variation
e4 Nf6 d3|Alekhine's Defense, Maróczy Variation
e4 Nf6 Bc4|Alekhine's Defense, Krejcik Variation
e4 Nf6 e5 Nd5|Alekhine's Defense
e4 Nf6 e5 Ng8|Alekhine's Defense, Brooklyn Variation
e4 Nf6 e5 Nd5 c4 Nb6 c5|Alekhine's Defense, Two Pawns Attack
e4 Nf6 e5 Nd5 d4 d6|Alekhine's Defense, Normal Variation
e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4|Alekhine's Defense, Four Pawns Attack
e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 exd6|Alekhine's Defense, Exchange Variation
e4 Nf6 e5 Nd5 d4 d6 Nf3|Alekhine's Defense, Modern Variation
e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4|Alekhine's Defense, Modern Variation, Main Line
e4 Nf6 e5 Nd5 d4 d6 Nf3 dxe5|Alekhine's Defense, Modern Variation, Larsen Variation
e4 Nc6|Nimzowitsch Defense
e4 Nc6 d4 d5|Nimzowitsch Defense, Scandinavian Variation
e4 Nc6 d4 e5|Nimzowitsch Defense, Kennedy Variation
e4 Nc6 Nf3|Nimzowitsch Defense
e4 Nc6 d4 d6|Nimzowitsch Defense, Mikenas Variation
d4|Queen's Pawn Opening
d4 a6|Queen's Pawn Opening, Australian Defense
d4 b5|Polish Defense
d4 b6|English Defense
d4 b6 c4 e6|English Defense
d4 c5|Old Benoni Defense
d4 c5 d5|Old Benoni Defense
d4 c5 d5 e5|Czech Benoni Defense
d4 c5 dxc5|Old Benoni Defense, Benoni Gambit Accepted
d4 c6|Queen's Pawn Opening, Slav Formation
d4 d6|Rat Defense
d4 e5|Englund Gambit
d4 e5 dxe5 Nc6 Nf3 Qe7|Englund Gambit, Main Line
d4 e5 dxe5 d6|Englund Gambit, Hartlaub-Charlick Gambit
d4 e6|Horwitz Defense
d4 e6 c4 b6|English Defense
d4 e6 c4 Bb4|Keres Defense
d4 g6|Modern Defense
d4 Nc6|Queen's Knight Defense
d4 Nc6 c4 e5|Queen's Knight Defense, Bogoljubow-Mikenas Variation
d4 g5|Borg Gambit
d4 f5|Dutch Defense
d4 f5 e4|Dutch Defense, Staunton Gambit
d4 f5 e4 fxe4 Nc3 Nf6 Bg5|Dutch Defense, Staunton Gambit Accepted
d4 f5 Bg5|Dutch Defense, Hopton Attack
d4 f5 Nc3|Dutch Defense, Raphael Variation
d4 f5 g4|Dutch Defense, Krejcik Gambit
d4 f5 g3|Dutch Defense, Fianchetto Attack
d4 f5 c4|Dutch Defense, Queen's Gambit Variation
d4 f5 c4 Nf6 g3 e6|Dutch Defense, Classical Variation
d4 f5 c4 Nf6 g3 e6 Bg2 d5|Dutch Defense, Stonewall Variation
d4 f5 c4 Nf6 g3 e6 Bg2 Be7 Nf3 O-O O-O d5|Dutch Defense, Stonewall Variation
d4 f5 c4 Nf6 g3 e6 Bg2 Be7 Nf3 O-O O-O d6|Dutch Defense, Classical Variation, Ilyin-Zhenevsky System
d4 f5 c4 Nf6 g3 g6|Dutch Defense, Leningrad Variation
d4 f5 c4 Nf6 g3 g6 Bg2 Bg7 Nf3 O-O O-O d6|Dutch Defense, Leningrad Variation, Main Line
d4 d5|Queen's Pawn Game
d4 d5 e4|Blackmar-Diemer Gambit
d4 d5 e4 dxe4 Nc3 Nf6 f3|Blackmar-Diemer Gambit Accepted
d4 d5 e4 dxe4 Nc3 Nf6 f3 exf3 Nxf3|Blackmar-Diemer Gambit Accepted
d4 d5 e4 dxe4 Nc3 e5|Blackmar-Diemer Gambit, Lemberger Countergambit
d4 d5 e3|Queen's Pawn Game, Stonewall Attack
d4 d5 e3 Nf6 Bd3 c5 c3 Nc6 f4|Stonewall Attack
d4 d5 f4|Queen's Pawn Game, Mason Variation
d4 d5 g3|Queen's Pawn Game, Fianchetto Variation
d4 d5 Bg5|Queen's Pawn Game, Levitsky Attack
d4 d5 Nc3|Queen's Pawn Game, Chigorin Variation
d4 d5 Nc3 Nf6 Bg5|Richter-Veresov Attack
d4 d5 Nc3 Nf6 Bf4|Jobava London System
d4 Nf6 Nc3 d5 Bf4|Jobava London System
d4 d5 Bf4|London System
d4 d5 Bf4 c5 e4|London System, Steinitz Countergambit
d4 d5 Bf4 Nf6 e3 c5|London System
d4 d5 Nf3|Queen's Pawn Game, Zukertort Variation
d4 d5 Nf3 Nf6|Queen's Pawn Game, Symmetrical Variation
d4 d5 Nf3 Nf6 Bf4|London System
d4 d5 Nf3 Nf6 Bg5|Queen's Pawn Game, Torre Attack
d4 d5 Nf3 Nf6 e3|Queen's Pawn Game, Colle System
d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3|Colle System
d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 b3|Colle-Zukertort System
d4 d5 Nf3 Nf6 g3|Queen's Pawn Game, Fianchetto Variation
d4 d5 Nf3 Nc6|Queen's Pawn Game, Chigorin Defense
d4 d5 c4|Queen's Gambit
d4 d5 c4 Bf5|Queen's Gambit Declined, Baltic Defense
d4 d5 c4 c5|Queen's Gambit Declined, Austrian Defense
d4 d5 c4 e5|Albin Countergambit
d4 d5 c4 e5 dxe5 d4|Albin Countergambit
d4 d5 c4 e5 dxe5 d4 e3 Bb4 Bd2 dxe3|Albin Countergambit, Lasker Trap
d4 d5 c4 Nc6|Chigorin Defense
d4 d5 c4 Nf6|Queen's Gambit Declined, Marshall Defense
d4 d5 c4 dxc4|Queen's Gambit Accepted
d4 d5 c4 dxc4 e3|Queen's Gambit Accepted, Old Variation
d4 d5 c4 dxc4 e4|Queen's Gambit Accepted, Central Variation
d4 d5 c4 dxc4 Nf3|Queen's Gambit Accepted, Normal Variation
d4 d5 c4 dxc4 Nf3 a6|Queen's Gambit Accepted, Alekhine Defense
d4 d5 c4 dxc4 Nf3 Nf6 e3|Queen's Gambit Accepted, Normal Variation
d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6|Queen's Gambit Accepted, Classical Defense
d4 d5 c4 dxc4 Nc3|Queen's Gambit Accepted
d4 d5 c4 e6|Queen's Gambit Declined
d4 d5 c4 e6 Nf3|Queen's Gambit Declined
d4 d5 c4 e6 Nf3 Nf6 Nc3 Be7|Queen's Gambit Declined, Three Knights Variation
d4 d5 c4 e6 Nf3 Nf6 Nc3 Bb4|Queen's Gambit Declined, Ragozin Defense
d4 d5 c4 e6 Nf3 Nf6 Nc3 dxc4|Queen's Gambit Declined, Vienna Variation
d4 d5 c4 e6 Nf3 Nf6 g3|Catalan Opening
d4 d5 c4 e6 Nc3|Queen's Gambit Declined, Queen's Knight Variation
d4 d5 c4 e6 Nc3 a6|Queen's Gambit Declined, Janowski Variation
d4 d5 c4 e6 Nc3 Bb4|Queen's Gambit Declined
d4 d5 c4 e6 Nc3 Be7|Queen's Gambit Declined, Alatortsev Variation
d4 d5 c4 e6 Nc3 c5|Tarrasch Defense
d4 d5 c4 e6 Nc3 c5 cxd5 exd5|Tarrasch Defense
d4 d5 c4 e6 Nc3 c5 cxd5 cxd4|Tarrasch Defense, Schara-Hennig Gambit
d4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3|Tarrasch Defense, Rubinstein System
d4 d5 c4 e6 Nc3 c6|Semi-Slav Defense, Triangle System
d4 d5 c4 e6 Nc3 c6 e4|Semi-Slav Defense, Marshall Gambit
d4 d5 c4 e6 Nc3 c6 Nf3 dxc4|Semi-Slav Defense, Noteboom Variation
d4 d5 c4 e6 Nc3 Nf6|Queen's Gambit Declined, Normal Defense
d4 d5 c4 e6 Nc3 Nf6 Bf4|Queen's Gambit Declined, Harrwitz Attack
d4 d5 c4 e6 Nc3 Nf6 cxd5|Queen's Gambit Declined, Exchange Variation
d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5|Queen's Gambit Declined, Exchange Variation, Positional Variation
d4 d5 c4 e6 Nc3 Nf6 cxd5 Nxd5|Queen's Gambit Declined, Semi-Tarrasch Defense
d4 d5 c4 e6 Nc3 Nf6 Nf3 c5|Queen's Gambit Declined, Semi-Tarrasch Defense
d4 d5 c4 e6 Nc3 Nf6 Bg5|Queen's Gambit Declined, Modern Variation
d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7|Queen's Gambit Declined, Modern Variation, Knight Defense
d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4|Queen's Gambit Declined, Elephant Trap
d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 e3 c6 Nf3 Qa5|Queen's Gambit Declined, Cambridge Springs Defense
d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7|Queen's Gambit Declined, Orthodox Defense
d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6|Queen's Gambit Declined, Tartakower Defense
d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 Ne4|Queen's Gambit Declined, Lasker Defense
d4 d5 c4 c6|Slav Defense
d4 d5 c4 c6 cxd5|Slav Defense, Exchange Variation
d4 d5 c4 c6 cxd5 cxd5|Slav Defense, Exchange Variation
d4 d5 c4 c6 Nc3|Slav Defense
d4 d5 c4 c6 Nc3 e5|Slav Defense, Winawer Countergambit
d4 d5 c4 c6 Nc3 dxc4|Slav Defense
d4 d5 c4 c6 Nf3|Slav Defense, Modern Line
d4 d5 c4 c6 Nf3 Nf6|Slav Defense, Modern Line
d4 d5 c4 c6 Nf3 Nf6 e3|Slav Defense, Quiet Variation
d4 d5 c4 c6 Nf3 Nf6 e3 Bf5|Slav Defense, Quiet Variation, Schallopp Defense
d4 d5 c4 c6 Nf3 Nf6 Nc3|Slav Defense, Three Knights Variation
d4 d5 c4 c6 Nf3 Nf6 Nc3 a6|Slav Defense, Chebanenko Variation
d4 d5 c4 c6 Nf3 Nf6 Nc3 g6|Slav Defense, Schlechter Variation
d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4|Slav Defense, Alapin Variation
d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5|Slav Defense, Czech Variation
d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bg4|Slav Defense, Steiner Variation
d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 e4|Slav Defense, Geller Gambit
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6|Semi-Slav Defense
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 Bg5|Semi-Slav Defense
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 Bg5 h6 Bh4|Semi-Slav Defense, Anti-Moscow Gambit
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 Bg5 dxc4 e4 b5|Semi-Slav Defense, Botvinnik System
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 Bg5 h6|Semi-Slav Defense, Moscow Variation
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7|Semi-Slav Defense, Main Line
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5|Semi-Slav Defense, Meran Variation
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Qc2 Bd6|Semi-Slav Defense, Stoltz Variation
d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Qc2 Bd6 g4|Semi-Slav Defense, Shabalov Attack
d4 Nf6|Indian Defense
d4 Nf6 Bf4|London System
d4 Nf6 Bg5|Trompowsky Attack
d4 Nf6 Bg5 Ne4|Trompowsky Attack
d4 Nf6 Bg5 e6|Trompowsky Attack, Classical Defense
d4 Nf6 f3|Indian Defense, Paleface Attack
d4 Nf6 g4|Indian Defense, Gibbins-Weidenhagen Gambit
d4 Nf6 e4|Indian Defense, Omega Gambit
d4 Nf6 Nc3|Indian Defense, Queen's Knight Variation
d4 Nf6 Nc3 d5 Bg5|Richter-Veresov Attack
d4 Nf6 Nf3|Indian Defense, Knights Variation
d4 Nf6 Nf3 e6 Bg5|Torre Attack
d4 Nf6 Nf3 e6|Indian Defense, Knights Variation
d4 Nf6 Nf3 c5|Indian Defense, Spielmann-Indian Variation
d4 Nf6 Nf3 e6 Bf4|London System
d4 Nf6 Nf3 g6|Indian Defense, East Indian Defense
d4 Nf6 Nf3 g6 Bf4|London System, King's Indian Setup
d4 Nf6 Nf3 g6 Bg5|Torre Attack, Fianchetto Defense
d4 Nf6 Nf3 g6 Nc3 d5|Barry Attack
d4 Nf6 Nf3 g6 Nc3 d5 Bf4|Barry Attack
d4 Nf6 c4|Indian Defense
d4 Nf6 c4 Nc6|Black Knights' Tango
d4 Nf6 c4 d6|Old Indian Defense
d4 Nf6 c4 d6 Nc3 e5|Old Indian Defense, Main Line
d4 Nf6 c4 d6 Nc3 Bf5|Old Indian Defense, Janowski Variation
d4 Nf6 c4 e5|Budapest Gambit
d4 Nf6 c4 e5 dxe5 Ng4|Budapest Gambit
d4 Nf6 c4 e5 dxe5 Ng4 Bf4|Budapest Gambit, Rubinstein Variation
d4 Nf6 c4 e5 dxe5 Ng4 Nf3|Budapest Gambit, Adler Variation
d4 Nf6 c4 e5 dxe5 Ng4 e4|Budapest Gambit, Alekhine Variation
d4 Nf6 c4 e5 dxe5 Ne4|Budapest Gambit, Fajarowicz Variation
d4 Nf6 c4 c5|Benoni Defense
d4 Nf6 c4 c5 d5 e5|Czech Benoni Defense
d4 Nf6 c4 c5 d5 b5|Benko Gambit
d4 Nf6 c4 c5 d5 b5 cxb5 a6|Benko Gambit
d4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6|Benko Gambit Accepted
d4 Nf6 c4 c5 d5 b5 cxb5 a6 b6|Benko Gambit, Pawn Return Variation
d4 Nf6 c4 c5 d5 b5 Nf3|Benko Gambit Declined, Main Line
d4 Nf6 c4 c5 d5 e6|Modern Benoni Defense
d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6|Modern Benoni Defense
d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 f4|Modern Benoni Defense, Four Pawns Attack
d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 f4 Bg7 Bb5|Modern Benoni Defense, Taimanov Variation
d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3|Modern Benoni Defense, Classical Variation
d4 Nf6 c4 c5 d5 e6 Nf3 b5|Blumenfeld Countergambit
d4 Nf6 c4 g6|King's Indian Defense
d4 Nf6 c4 g6 f3|Indian Defense, Anti-Grünfeld
d4 Nf6 c4 g6 g3|King's Indian Defense, Fianchetto Variation
d4 Nf6 c4 g6 Nc3|King's Indian Defense
d4 Nf6 c4 g6 Nc3 d5|Grünfeld Defense
d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5|Grünfeld Defense, Exchange Variation
d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7|Grünfeld Defense, Exchange Variation
d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Bc4|Grünfeld Defense, Exchange Variation, Classical Variation
d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3|Grünfeld Defense, Exchange Variation, Modern Exchange Variation
d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 Na4|Grünfeld Defense, Nadanian Variation
d4 Nf6 c4 g6 Nc3 d5 Bf4|Grünfeld Defense, Brinckmann Attack
d4 Nf6 c4 g6 Nc3 d5 Bg5|Grünfeld Defense, Stockholm Variation
d4 Nf6 c4 g6 Nc3 d5 Nf3|Grünfeld Defense, Three Knights Variation
d4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Qb3|Grünfeld Defense, Russian Variation
d4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Bg5|Grünfeld Defense, Petrosian System
d4 Nf6 c4 g6 Nc3 Bg7|King's Indian Defense
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6|King's Indian Defense, Normal Variation
d4 Nf6 c4 g6 Nc3 Bg7 e4 O-O|King's Indian Defense, Normal Variation
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3|King's Indian Defense, Sämisch Variation
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4|King's Indian Defense, Four Pawns Attack
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 h3|King's Indian Defense, Makogonov Variation
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Be2 O-O Bg5|King's Indian Defense, Averbakh Variation
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O|King's Indian Defense, Classical Variation
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5|King's Indian Defense, Orthodox Variation
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6|King's Indian Defense, Orthodox Variation, Aronin-Taimanov Defense
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7|King's Indian Defense, Mar del Plata Variation
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 b4|King's Indian Defense, Bayonet Attack
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 d5|King's Indian Defense, Petrosian Variation
d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 dxe5|King's Indian Defense, Exchange Variation
d4 Nf6 c4 g6 Nf3|King's Indian Defense
d4 Nf6 c4 g6 Nf3 Bg7|King's Indian Defense
d4 Nf6 c4 g6 Nc3 Bg7 Nf3|King's Indian Defense
d4 Nf6 c4 g6 Nc3 Bg7 Nf3 O-O|King's Indian Defense
d4 Nf6 c4 g6 Nc3 Bg7 Nf3 O-O Bg5|King's Indian Defense, Smyslov Variation
d4 Nf6 c4 g6 Nc3 Bg7 Nf3 O-O Bf4|King's Indian Defense
d4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7|Grünfeld Defense, Three Knights Variation
d4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Bf4|Grünfeld Defense, Three Knights Variation, Hungarian Variation
d4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Bf4 O-O|Grünfeld Defense, Three Knights Variation, Hungarian Variation
d4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 e3 O-O|Grünfeld Defense, Quiet System
d4 d5 c4 e6 Nf3 Nf6|Queen's Gambit Declined
d4 d5 Bf4 Nf6|London System
d4 d5 Bf4 Nf6 e3|London System
d4 f5 c4 e6|Dutch Defense
c4 c5 Nf3 Nc6|English Opening, Symmetrical Variation
d4 Nf6 c4 g6 Nf3 Bg7 g3|King's Indian Defense, Fianchetto Variation
d4 Nf6 c4 e6|Indian Defense, Normal Variation
d4 Nf6 c4 e6 Bg5|Neo-Indian Attack
d4 Nf6 c4 e6 g3|Catalan Opening
d4 Nf6 c4 e6 g3 d5|Catalan Opening
d4 Nf6 c4 e6 g3 d5 Bg2 dxc4|Catalan Opening, Open Defense
d4 Nf6 c4 e6 g3 d5 Bg2 dxc4 Nf3 Be7|Catalan Opening, Open Defense, Classical Line
d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3|Catalan Opening, Closed Variation
d4 Nf6 c4 e6 Nc3|Indian Defense, Normal Variation
d4 Nf6 c4 e6 Nc3 Bb4|Nimzo-Indian Defense
d4 Nf6 c4 e6 Nc3 Bb4 a3|Nimzo-Indian Defense, Sämisch Variation
d4 Nf6 c4 e6 Nc3 Bb4 Bg5|Nimzo-Indian Defense, Leningrad Variation
d4 Nf6 c4 e6 Nc3 Bb4 Qb3|Nimzo-Indian Defense, Spielmann Variation
d4 Nf6 c4 e6 Nc3 Bb4 Qc2|Nimzo-Indian Defense, Classical Variation
d4 Nf6 c4 e6 Nc3 Bb4 Qc2 d5|Nimzo-Indian Defense, Classical Variation, Noa Variation
d4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O|Nimzo-Indian Defense, Classical Variation, Keres Defense
d4 Nf6 c4 e6 Nc3 Bb4 f3|Nimzo-Indian Defense, Kmoch Variation
d4 Nf6 c4 e6 Nc3 Bb4 Nf3|Nimzo-Indian Defense, Three Knights Variation
d4 Nf6 c4 e6 Nc3 Bb4 g3|Nimzo-Indian Defense, Romanishin Variation
d4 Nf6 c4 e6 Nc3 Bb4 e3|Nimzo-Indian Defense, Normal Line
d4 Nf6 c4 e6 Nc3 Bb4 e3 b6|Nimzo-Indian Defense, Fischer Variation
d4 Nf6 c4 e6 Nc3 Bb4 e3 c5|Nimzo-Indian Defense, Normal Line
d4 Nf6 c4 e6 Nc3 Bb4 e3 c5 Nf3 Nc6 Bd3 Bxc3 bxc3 d6|Nimzo-Indian Defense, Hübner Variation
d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O|Nimzo-Indian Defense, Normal Line
d4 Nf6 c4 e6 Nf3|Indian Defense, Anti-Nimzo-Indian
d4 Nf6 c4 e6 Nf3 Bb4|Bogo-Indian Defense
d4 Nf6 c4 e6 Nf3 Bb4 Bd2|Bogo-Indian Defense
d4 Nf6 c4 e6 Nf3 Bb4 Nbd2|Bogo-Indian Defense, Grünfeld Variation
d4 Nf6 c4 e6 Nf3 b6|Queen's Indian Defense
d4 Nf6 c4 e6 Nf3 b6 a3|Queen's Indian Defense, Petrosian Variation
d4 Nf6 c4 e6 Nf3 b6 e3|Queen's Indian Defense, Spassky System
d4 Nf6 c4 e6 Nf3 b6 g3|Queen's Indian Defense, Fianchetto Variation
d4 Nf6 c4 e6 Nf3 b6 g3 Ba6|Queen's Indian Defense, Fianchetto Variation, Nimzowitsch Variation
d4 Nf6 c4 e6 Nf3 b6 g3 Bb7|Queen's Indian Defense, Fianchetto Traditional
c4|English Opening
c4 b6|English Opening, English Defense
c4 c6|English Opening, Caro-Kann Defensive System
c4 c6 Nf3 d5 b3|Réti Opening, Anglo-Slav Variation
c4 d5|English Opening, Anglo-Scandinavian Defense
c4 e6|English Opening, Agincourt Defense
c4 f5|English Opening, Anglo-Dutch Defense
c4 g5|English Opening, Myers Defense
c4 g6|English Opening, Great Snake Variation
c4 c5|English Opening, Symmetrical Variation
c4 c5 Nf3|English Opening, Symmetrical Variation
c4 c5 Nf3 Nf6 d4 cxd4 Nxd4|English Opening, Symmetrical Variation, Anti-Benoni Variation
c4 c5 Nc3|English Opening, Symmetrical Variation, Normal Variation
c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7|English Opening, Symmetrical Variation, Fianchetto Variation
c4 c5 Nc3 Nf6 Nf3 d5|English Opening, Symmetrical Variation
c4 e5|English Opening, King's English Variation
c4 e5 g3|English Opening, King's English Variation
c4 e5 Nf3|English Opening, King's English Variation, Nimzowitsch Variation
c4 e5 Nf3 e4|English Opening, Nimzowitsch-Flohr Variation
c4 e5 Nc3|English Opening, King's English Variation, Reversed Sicilian
c4 e5 Nc3 Bb4|English Opening, Kramnik-Shirov Counterattack
c4 e5 Nc3 Nc6|English Opening, King's English Variation, Reversed Closed Sicilian
c4 e5 Nc3 Nf6|English Opening, King's English Variation, Two Knights Variation
c4 e5 Nc3 Nf6 Nf3 Nc6|English Opening, King's English Variation, Four Knights Variation
c4 e5 Nc3 Nf6 Nf3 Nc6 g3|English Opening, Four Knights System, Fianchetto Line
c4 Nf6|English Opening, Anglo-Indian Defense
c4 Nf6 Nc3|English Opening, Anglo-Indian Defense, Queen's Knight Variation
c4 Nf6 Nc3 d5|English Opening, Anglo-Indian Defense, Anglo-Grünfeld Variation
c4 Nf6 Nc3 e6 e4|English Opening, Mikenas-Carls Variation
c4 Nf6 Nc3 g6 e4|English Opening, Anglo-Indian Defense, King's Indian Formation
c4 Nf6 Nf3|English Opening, Anglo-Indian Defense, King's Knight Variation
c4 Nf6 g3|English Opening, Anglo-Indian Defense
Nf3|Réti Opening
Nf3 c5|Réti Opening, Sicilian Invitation
Nf3 d6|Réti Opening, Wade Defense
Nf3 f5|Réti Opening, Dutch Variation
Nf3 g5|Réti Opening, Herrström Gambit
Nf3 Nc6|Réti Opening, Black Mustang Defense
Nf3 Nf6|Réti Opening
Nf3 Nf6 g3|Réti Opening, King's Indian Attack
Nf3 d5|Réti Opening
Nf3 d5 c4|Réti Opening
Nf3 d5 c4 d4|Réti Opening, Advance Variation
Nf3 d5 c4 dxc4|Réti Opening, Réti Accepted
Nf3 d5 c4 c6|Réti Opening, Anglo-Slav Variation
Nf3 d5 c4 e6|Réti Opening
Nf3 d5 b3|Réti Opening, Nimzowitsch-Larsen Attack
Nf3 d5 g3|King's Indian Attack
Nf3 d5 g3 Nf6 Bg2|King's Indian Attack
Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3|King's Indian Attack
Nf3 d5 g3 Bg4 Bg2 Nd7|King's Indian Attack, Keres Variation
Nf3 d5 g3 c5 Bg2 Nc6|King's Indian Attack, Sicilian Variation
Nf3 d5 e4|Tennison Gambit
g3|King's Fianchetto Opening
g3 d5 Bg2 e5|King's Fianchetto Opening
g3 e5|King's Fianchetto Opening
g3 Nf6 Bg2|King's Fianchetto Opening
b3|Nimzo-Larsen Attack
b3 d5|Nimzo-Larsen Attack, Classical Variation
b3 d5 Bb2|Nimzo-Larsen Attack, Classical Variation
b3 e5|Nimzo-Larsen Attack, Modern Variation
b3 e5 Bb2 Nc6|Nimzo-Larsen Attack, Modern Variation
b3 Nf6|Nimzo-Larsen Attack, Indian Variation
b3 c5|Nimzo-Larsen Attack, English Variation
b3 b6|Nimzo-Larsen Attack, Symmetrical Variation
f4|Bird's Opening
f4 d5|Bird's Opening, Dutch Variation
f4 d5 Nf3 Nf6 e3|Bird's Opening, Dutch Variation
f4 d5 b3|Bird's Opening, Lasker Variation
f4 e5|Bird's Opening, From's Gambit
f4 e5 fxe5 d6 exd6 Bxd6|Bird's Opening, From's Gambit, Main Line
f4 e5 fxe5 d6 exd6 Bxd6 Nf3 g5|Bird's Opening, From's Gambit, Lasker Variation
f4 e5 fxe5 Nc6|Bird's Opening, Schlechter Gambit
f4 g5|Bird's Opening, Hobbs Gambit
f4 Nh6|Bird's Opening, Horsefly Defense
b4|Polish Opening
b4 e5|Polish Opening
b4 e5 Bb2 Bxb4 Bxe5|Polish Opening
b4 Nf6 Bb2 g6|Polish Opening, King's Indian Variation
b4 e5 Bb2 d6|Polish Opening, Czech Defense
b4 e5 Bb2 f6|Polish Opening, Tartakower Gambit
b4 Nh6|Polish Opening, Tübingen Variation
b4 c6|Polish Opening, Outflank Variation
b4 c5|Polish Opening, Birmingham Gambit
b4 d5 Bb2|Polish Opening
b4 Nf6 Bb2|Polish Opening
g4|Grob Opening
g4 d5|Grob Opening
g4 d5 Bg2 Bxg4 c4|Grob Opening, Fritz Gambit
g4 d5 Bg2 c6|Grob Opening
g4 d5 Bg2 c6 g5|Grob Opening, Spike Attack
g4 d5 h3|Grob Opening
g4 e5|Grob Opening
g4 g5|Grob Opening, Double Grob
Nc3|Van Geet Opening
Nc3 c5|Van Geet Opening
Nc3 c5 Nf3|Van Geet Opening, Sicilian Two Knights
Nc3 d5|Van Geet Opening
Nc3 d5 e4|Van Geet Opening, Scandinavian Variation
Nc3 d5 e4 d4|Van Geet Opening, Grünfeld Defense
Nc3 e5|Van Geet Opening, Reversed Nimzowitsch
Nc3 Nf6|Van Geet Opening
Nc3 Nf6 g4|Van Geet Opening, Tübingen Gambit
e3|Van't Kruijs Opening
e3 e5|Van't Kruijs Opening
e3 e5 Nc3 d5|Van't Kruijs Opening
e3 d5|Van't Kruijs Opening
d3|Mieses Opening
d3 c5|Mieses Opening
d3 d5|Mieses Opening
d3 e5|Mieses Opening, Reversed Rat
c3|Saragossa Opening
c3 d5|Saragossa Opening
c3 e5|Saragossa Opening
f3|Barnes Opening
f3 e5|Barnes Opening
f3 d5 e4|Barnes Opening, Gedult Gambit
f3 e5 Kf2|Barnes Opening, Hammerschlag Variation
f3 e5 g4 Qh4|Barnes Opening, Fool's Mate
g4 e5 f3 Qh4|Grob Opening, Fool's Mate
a4|Ware Opening
a4 e5|Ware Opening
a4 d5|Ware Opening
a4 e5 h4|Ware Opening, Crab Variation
h3|Clemenz Opening
h3 e5|Clemenz Opening
h3 d5|Clemenz Opening
h4|Kádas Opening
h4 d5|Kádas Opening
h4 e5|Kádas Opening
Na3|Sodium Attack
Na3 e5|Sodium Attack
Na3 d5|Sodium Attack
Nh3|Amar Opening
Nh3 d5|Amar Opening
Nh3 d5 g3 e5 f4|Amar Opening, Paris Gambit
Nh3 e5|Amar Opening
a3 e5|Anderssen's Opening
a3 d5|Anderssen's Opening
a3 c5|Anderssen's Opening
a3 e6|Anderssen's Opening
a3 g6|Anderssen's Opening
a3 b6|Anderssen's Opening
a3 c6|Anderssen's Opening
a3 d6|Anderssen's Opening
a3 f5|Anderssen's Opening
a3 b5|Anderssen's Opening
a3 a5|Anderssen's Opening
a3 a6|Anderssen's Opening
a3 h6|Anderssen's Opening
a3 h5|Anderssen's Opening
a3 g5|Anderssen's Opening
a3 g6 g4|Anderssen's Opening, Andersspike
a3 f6|Anderssen's Opening
a3 Nf6|Anderssen's Opening
a3 Nc6|Anderssen's Opening
a3 Na6|Anderssen's Opening
a3 Nh6|Anderssen's Opening
`;
export const OPENINGS = LINES.trim().split('\n').map((l) => { const [moves, name] = l.trim().split('|'); return [moves.split(' '), name]; });
const plain = (san) => String(san || '').replace(/[+#]$/, '');
const BY_MOVES = new Map(OPENINGS.map(([line, name]) => [line.join(' '), name]));
const LONGEST = Math.max(...OPENINGS.map(([line]) => line.length));

// ---- the same position in another order. A position is its pieces, the side to move and what may still castle.
const keyOf = (pos) => `${pos.board.map((p) => p || '.').join('')}${pos.turn}${pos.castling}`;
// One move of a line on a position. Quicker than rules.js parseMove, which writes every legal move out first.
export function step(pos, san) {
  const m = /^(?:([NBRQK])([a-h])?([1-8])?x?([a-h][1-8])|([a-h])(?:x([a-h][1-8])|([1-8]))|(O-O-O|O-O))$/.exec(plain(san)); if (!m) return null;
  const [, piece, file, row, to, pawn, takes, up, castle] = m;
  const fits = legalMoves(pos).filter((x) => {
    if (castle) return x.flags === (castle === 'O-O' ? 'k' : 'q');
    if ('kq'.includes(x.flags)) return false; const from = sqName(x.from);
    if (piece) return x.piece.toUpperCase() === piece && sqName(x.to) === to && (!file || from[0] === file) && (!row || from[1] === row);
    return x.piece.toUpperCase() === 'P' && from[0] === pawn && sqName(x.to) === (takes || pawn + up) && !x.promo;
  });
  return fits.length === 1 ? makeMove(pos, fits[0]) : null;
}
let places = null; // position -> name, made the first time a game leaves the lines above
function byPosition() {
  if (places) return places;
  places = new Map(); const seen = new Map([['', parseFen(START_FEN)]]);
  for (const [line, name] of OPENINGS) {
    let path = ''; let pos = seen.get('');
    for (const san of line) { const next = path ? `${path} ${san}` : san; if (!seen.has(next)) seen.set(next, step(pos, san)); pos = seen.get(next); path = next; if (!pos) break; }
    if (pos && !places.has(keyOf(pos))) places.set(keyOf(pos), name);
  }
  return places;
}
// The last opening a game went through: { name, plies: after how many moves }. A game from another start has none.
const known = new Map(); // the answer for the moves so far (a board is drawn again and again)
export function openingAt(sans = [], fen0 = '') {
  if (!sans.length || (fen0 && fen0 !== START_FEN)) return { name: '', plies: 0 };
  const moves = sans.slice(0, LONGEST).map(plain); const key = moves.join(' ');
  if (known.has(key)) return known.get(key);
  let out = { name: '', plies: 0 };
  for (let n = moves.length; n > 0; n--) { const name = BY_MOVES.get(moves.slice(0, n).join(' ')); if (name) { out = { name, plies: n }; break; } }
  if (out.plies < moves.length) {
    let pos = parseFen(START_FEN);
    for (let i = 0; i < moves.length && pos; i++) { pos = step(pos, moves[i]); if (pos && i + 1 > out.plies) { const name = byPosition().get(keyOf(pos)); if (name) out = { name, plies: i + 1 }; } }
  }
  if (known.size > 200) known.clear();
  known.set(key, out); return out;
}
