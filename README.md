# Relay | Two-driver dispatch
Carson Davis · Kean University · Project 2

Live app https://relay-dispatch-cd.vercel.app/

## Run
Install Node.js 22 or 24 and npm. From this directory run:

    npm ci
    npm test
    npm start

Open http://localhost:3000. The only direct runtime dependency is Express 5, with versions in package-lock.json. No API keys, database, GPU or AI subscription. Vercel serves public/ and api/plan.js. Import the project root using the Other preset and no build command. The current deployment was made directly from files. A Git push alone will not update that deployment.

## Demonstrate
Select First pass, expand checkDeadlines and logisticPolicy, and inspect the two courier bids. Select R1 and inspect swapPairs. Select R2. Delay Violet, then clear the delay. Under Edit stops choose Simulate outage, run and inspect the first-pass recovery event. Set cap 0 to bypass revision. Return to Edit stops > Reset sample > Run agents. Save audit exports every round. Export CSV contains the selected round only. Check all deadlines and actual road conditions before using a sheet.

One to twenty rows of headerless latitude,longitude,deadline,service CSV. Times are whole minutes since a shared start. See example.csv. Driver delays are 0–240 minutes. Deadlines are 1–720, service 0–60, speed 5–100 km/h. Optional matrix rows and columns follow depot then stop IDs, in minutes. The default uses a 1.3 distance multiplier and approximate speed. Road mode sends coordinates to the public OSRM demo endpoint, which has no availability guarantee. Use only occasional non-sensitive examples. Road times exclude live traffic. Points may overlap. Lines show order only. No capacity, pickup, shift or depot-return rules.

## Inspect and reproduce
POST /api/plan with public/sample.json as JSON. GET /api/plan runs the built-in example. GET accepts ?case=first, ?case=outage and ?case=invalid. Calls have no persistent state. The browser sends coordinates to the backend, but exported JSON omits coordinates and provider errors. Travel times may still be identifying. Keep driver CSV files private. Do not commit .env or personal manifests.

engine.js implements the agents, simulation and handoffs. Scores minimize misses, late minutes, finish time and then driving minutes in that order. Round zero is the greedy plan. Each commit is audited again. A no-bid stop is local to the searched moves. This uses classical search agents and a learned selector, with no LLM. Run node train.js to rebuild weights on seeded synthetic cases, then npm test in a fresh process. The training branch compares both strategies for supervision. Production chooses the model's preferred strategy first and switches on failure. The fixed comparator sets the weights to zero (ties favor insertion). No test calls a paid service.

Evidence files include the sample, failed-provider fixture, 200 benchmark cases, training output, local browser observations, and initial deployed endpoint checks. Re-running tests refreshes evidence/tests.json, sample.json and outage.json. The static public benchmark snapshot corresponds to the supplied seed. node verify.js evidence/sample.json verifies an audit checksum. This is an integrity check, not a digital signature.

## Git handoff
To restore committed history from the supplied bundle:

    git clone Relay.bundle relay-dispatch
    cd relay-dispatch
    git remote remove origin

GitHub https://github.com/rarecarson-png/relay-dispatch

The live deployment is independent of GitHub. Run tectonic Relay.tex inside paper/ to compile the report. The presentation directory includes speaker notes and a captioned local demonstration.

## Scope and attribution
Course project prepared with OpenAI ChatGPT/Codex assistance for design, implementation, synthetic testing, analysis, writing, slides and demo capture. No midterm performance result has been established. The earlier Pokémon grid lab handout is context only. CHAINS inspired the auditable workflow. Map routing attribution © OpenStreetMap contributors, https://www.openstreetmap.org/copyright via https://project-osrm.org/.
