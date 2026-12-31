# Poker

Private Texas Hold'em for friends, on phones and desktops. Play money only.
One Cloudflare Worker serves the site, a D1 database holds accounts, and each live table
is a Durable Object.

## How the deck is kept fair

1. The server shuffles all 52 cards with cryptographic random numbers and an unbiased Fisher-Yates shuffle.
2. It sends every player a seal (a salted SHA-256 hash) for each card before anything is dealt.
3. Each player's browser then picks a random cut. The cuts are added together and applied to the sealed deck.
4. After the hand, each browser checks every card it saw against the seals.

The code is in `public/js/fair.js`, which the server and the browser both run.
Each player is only sent cards they are allowed to see (`viewFor` in `src/game/engine.js`).

## Files

- `src/worker.js`: web requests
- `src/auth.js`: accounts and sessions
- `src/table-room.js`: live tables
- `src/league.js`: leagues, saved games and standings
- `src/game/`: rules, hand ranking and league points
- `public/`: pages, styles and browser code
- `schema.sql`: database tables

## Run it on a computer

Needs Node 22. In the project folder:

    npm install
    cp .dev.vars.example .dev.vars
    npm run db:local
    npm run dev

`npm test` runs the rules and fairness tests.

## Put it on Cloudflare

1. In Storage & Databases > D1, create a database called `poker-db`. Paste `schema.sql` into its Console and run it.
2. Copy the Database ID into `wrangler.jsonc`, then commit and push.
3. In Workers, create a Worker called `poker` from this GitHub repo. The deploy command is `npx wrangler deploy`.
4. In the Worker's Settings, add a **secret** called `INVITE_CODE`, something hard to guess. An admin needs it once, to create their own account at `/login?setup`. Admins add everyone else in the lobby.
5. Later, add your own domain under Settings > Domains & Routes.

## House rules

2,000 starting chips, blinds from 10/20 going up every 15 minutes of play, 30 seconds a turn. Change them at the top of `src/game/engine.js`; new tables use the new values.
The dealer button moves to the next active player each hand. New players join on the next hand without posting an extra blind.
Each player gets one rebuy, offered when they run out of chips. When one person has every chip and nobody can rebuy, they win
and anyone seated can start a new game. If the game is only waiting on rebuy choices, players get 60 seconds to decide.
Once knockouts leave three players, anyone already away is out and their chips go into the next pot. From then on, a player
can miss three deals before the same happens to them. If only one player is left at the table, the others get three minutes to return.
Admins can pause a game, start tables and reset passwords. List their usernames under `ADMINS` in `wrangler.jsonc`.
Only admins can start a table. Tables are named by date, such as `DEC-27-26-1`.
Admins add players and set passwords in the lobby. Players can change their own password there too.

## Leagues

An admin starts each table for a league or just for fun. Only players in the league can sit at its tables.
A win is worth 5 points, second 3, third 1, and winning the most hands 1 more (everyone tied gets it). A hand won is the main pot or a share of it.
Two players knocked out in the same hand are split by the chips they started it with. Games need at least four players to count.
An admin can end a game early from Scores; places then go by chips. On the league page an admin can choose players, stop a game counting, and end or reopen the league.
The points are at the top of `src/game/points.js`.
