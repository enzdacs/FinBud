const { json, guard } = require('./lib/auth');

exports.handler = async (event) => {
  const { error } = await guard(event);
  if (error) return error;

  const text = ((event.queryStringParameters || {}).text || '').trim();
  if (text.length < 2 || text.length > 200) {
    return json(400, { error: 'Search text must be 2 to 200 characters' });
  }

  try {
    const response = await fetch(
      `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(text)}&apiKey=${process.env.GEOAPIFY_API_KEY}`
    );
    return json(response.ok ? 200 : 502, await response.json());
  } catch (e) {
    return json(500, { error: 'Failed to geocode address' });
  }
};
