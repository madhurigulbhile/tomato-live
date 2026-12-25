require('dotenv').config();
const Redis = require('ioredis');
const redis = new Redis(process.env.REDIS_URL);

(async () => {
  console.log('Waiting orders:', await redis.zcard('dispatch:queue'));
  await redis.del('dispatch:queue');
  console.log('Queue cleared');
  redis.disconnect();
})();