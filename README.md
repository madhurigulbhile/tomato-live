# Tomato Live
Backend for food order dispatch and live tracking.

- Live: https://tomato-live-wbml.onrender.com
- API docs: https://tomato-live-wbml.onrender.com/docs

## Tech
Node.js, Express, MongoDB, Redis, Server-Sent Events, Groq

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and fill the values
3. `node server.js`
4. In a second terminal: `node test.js`

## Tests
- Race test: `node --test race.test.js`
- Load test: `node simulator.js` (200 orders, 100 riders)

## Test logins
Password for all: `Demo@12345`
- customer@test.com
- restaurant@test.com
- rider@test.com
- admin@test.com

## Live tracking
`GET /api/orders/:id/track` with a Bearer token. It sends status, rider position and ETA every 2 seconds.

## Feature status
| Feature | Status |
|---|---|
| Auth and roles | Done |
| Order status flow, no duplicate orders | Done |
| Rider location and offline detection | Done |
| Dispatch with 30 second offers | Done |
| Live tracking with ETA | Done |
| Signed payment webhook | Done |
| AI support | Done |
| Race tests and simulator | Done |
| Rate limiting (login and AI support) | Done |

## AI usage log
I used Claude to plan the project, write most of the code, help fix errors and draft these documents. I ran and tested each step. The app uses Groq to write support answers from real order data.