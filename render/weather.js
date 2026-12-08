export async function fetchWeather({
  latitude = 41.85003,
  longitude = -87.65005,
} = {}) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(latitude));
  url.searchParams.set('longitude', String(longitude));
  url.searchParams.set('current', 'temperature_2m,weather_code');
  url.searchParams.set('temperature_unit', 'fahrenheit');
  url.searchParams.set('timezone', 'America/Chicago');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`weather HTTP ${res.status}`);
  const data = await res.json();
  const temp = Math.round(data.current?.temperature_2m ?? 0);
  const code = data.current?.weather_code ?? 0;
  return { temp, condition: weatherCodeLabel(code), code };
}

function weatherCodeLabel(code) {
  const map = {
    0: 'Clear',
    1: 'Mostly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Fog',
    51: 'Drizzle',
    61: 'Rain',
    63: 'Rain',
    65: 'Heavy rain',
    71: 'Snow',
    73: 'Snow',
    75: 'Heavy snow',
    80: 'Showers',
    95: 'Thunder',
  };
  return map[code] || 'Weather';
}
