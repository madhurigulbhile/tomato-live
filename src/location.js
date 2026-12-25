const Redis = require('ioredis');
const redis = new Redis(process.env.REDIS_URL);

async function saveLocation(riderId, lat, lng) {
  await redis.multi()
    .geoadd('riders:geo', lng, lat, riderId)    // where the rider is
    .zadd('riders:seen', Date.now(), riderId)   // when we last heard
    .exec();
}

// nearest online riders first
async function nearbyRiders(lat, lng, km = 5) {
  const ids = await redis.geosearch('riders:geo', 'FROMLONLAT', lng, lat, 'BYRADIUS', km, 'km', 'ASC');
  if (!ids.length) return [];
  const seen = await redis.zmscore('riders:seen', ...ids);
  return ids.filter((id, i) => Date.now() - Number(seen[i]) < 60000);
}

// remove riders silent for 60 seconds
setInterval(async () => {
  try {
    const old = await redis.zrangebyscore('riders:seen', 0, Date.now() - 60000);
    if (old.length) await redis.multi().zrem('riders:geo', ...old).zrem('riders:seen', ...old).exec();
  } catch (err) { console.error(err.message); }
}, 10000);

module.exports = { redis, saveLocation, nearbyRiders };