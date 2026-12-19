const { json, guard } = require('./lib/auth');

exports.handler = async (event) => {
  const { error } = await guard(event);
  if (error) return error;

  const { lat, lon } = event.queryStringParameters || {};
  const la = Number(lat), lo = Number(lon);
  if (!lat || !lon || !Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) {
    return json(400, { error: 'Invalid lat or lon' });
  }

  try {
    const response = await fetch(
      `https://api.geoapify.com/v1/geocode/reverse?lat=${la}&lon=${lo}&apiKey=${process.env.GEOAPIFY_API_KEY}`
    );
    return json(response.ok ? 200 : 502, await response.json());
  } catch (e) {
    return json(500, { error: 'Failed to reverse geocode' });
  }
};
