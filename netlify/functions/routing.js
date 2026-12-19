const { json, guard } = require('./lib/auth');

const MODES = ['drive', 'walk', 'bicycle', 'transit', 'truck', 'motorcycle', 'scooter'];
const POINT = '-?\\d{1,3}(?:\\.\\d+)?,-?\\d{1,3}(?:\\.\\d+)?';
const WAYPOINTS = new RegExp(`^${POINT}(?:\\|${POINT}){1,9}$`);

exports.handler = async (event) => {
  const { error } = await guard(event);
  if (error) return error;

  const { waypoints, mode } = event.queryStringParameters || {};
  const transportMode = mode || 'drive';
  if (!waypoints || !WAYPOINTS.test(waypoints)) {
    return json(400, { error: 'Invalid waypoints' });
  }
  if (!MODES.includes(transportMode)) {
    return json(400, { error: 'Invalid mode' });
  }

  try {
    const response = await fetch(
      `https://api.geoapify.com/v1/routing?waypoints=${encodeURIComponent(waypoints)}&mode=${transportMode}&apiKey=${process.env.GEOAPIFY_API_KEY}`
    );
    return json(response.ok ? 200 : response.status, await response.json());
  } catch (e) {
    return json(500, { error: 'Failed to get route' });
  }
};
