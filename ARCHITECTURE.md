# Architecture

```mermaid
flowchart LR
  Client --> API[Express API]
  API --> Mongo[(MongoDB)]
  API --> Redis[(Redis: locations and queue)]
  Redis --> Worker[Dispatch worker]
  Worker --> Mongo
  API -->|SSE| Customer
  API --> Groq[Groq AI]
  Pay[Payment provider] -->|signed webhook| API
```

## Data model
- **User:** role, capacity, activeOrders, lat, lng
- **Order:** customer, restaurant, rider, items, total, status, paid, idempotencyKey, drop
- **Offer:** order, rider, status, expiresAt
- **Payment:** event id, order id
- **Redis:** rider positions (GEO), last seen time, dispatch queue

## Safety
- One rider per order: assigned only if `riderId` is empty, in one atomic update.
- Capacity: a space is taken only if `activeOrders < capacity`.
- Late accept: the offer has expired, so the reply is 409.
- Duplicate orders: unique index on customer and idempotency key.

## Trade-offs
- The worker runs inside the API server. Simple, but it should be a separate service to scale.
- The worker handles 20 orders in parallel. Capacity is reserved in memory, so running many workers would need a shared lock. The final accept is still safe in the database.
- Tracking checks the database every 2 seconds. Redis Pub/Sub would scale better.
- ETA uses straight-line distance at 20 km/h, not real roads.
- Delay reasons come from fixed rules, not AI.