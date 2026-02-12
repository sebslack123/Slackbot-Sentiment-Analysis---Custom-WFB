/**
 * Weather Service for Stockholm
 * Fetches weather data from OpenWeatherMap API
 */

const STOCKHOLM_COORDS = {
  lat: 59.3293,
  lon: 18.0686
};

/**
 * Get weather emoji based on condition code
 */
function getWeatherEmoji(conditionCode) {
  const code = String(conditionCode);

  // Thunderstorm
  if (code.startsWith('2')) return '\u26c8\ufe0f';
  // Drizzle
  if (code.startsWith('3')) return '\ud83c\udf27\ufe0f';
  // Rain
  if (code.startsWith('5')) return '\ud83c\udf27\ufe0f';
  // Snow
  if (code.startsWith('6')) return '\u2744\ufe0f';
  // Atmosphere (fog, mist, etc.)
  if (code.startsWith('7')) return '\ud83c\udf2b\ufe0f';
  // Clear
  if (code === '800') return '\u2600\ufe0f';
  // Clouds
  if (code.startsWith('8')) {
    if (code === '801') return '\ud83c\udf24\ufe0f';
    if (code === '802') return '\u26c5';
    return '\u2601\ufe0f';
  }

  return '\ud83c\udf21\ufe0f';
}

/**
 * Get wind direction from degrees
 */
function getWindDirection(degrees) {
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round(degrees / 45) % 8;
  return directions[index];
}

/**
 * Format Unix timestamp to Stockholm local time
 */
function formatStockholmTime(unixTimestamp) {
  const date = new Date(unixTimestamp * 1000);
  return date.toLocaleTimeString('sv-SE', {
    timeZone: 'Europe/Stockholm',
    hour: '2-digit',
    minute: '2-digit'
  });
}

/**
 * Fetch current weather data from OpenWeatherMap
 */
async function fetchCurrentWeather(apiKey) {
  const url = `https://api.openweathermap.org/data/2.5/weather?lat=${STOCKHOLM_COORDS.lat}&lon=${STOCKHOLM_COORDS.lon}&appid=${apiKey}&units=metric`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`OpenWeatherMap API error: ${response.status} ${response.statusText}`);
  }

  return response.json();
}

/**
 * Fetch 5-day forecast (3-hour intervals) from OpenWeatherMap
 */
async function fetchForecast(apiKey) {
  const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${STOCKHOLM_COORDS.lat}&lon=${STOCKHOLM_COORDS.lon}&appid=${apiKey}&units=metric`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`OpenWeatherMap Forecast API error: ${response.status} ${response.statusText}`);
  }

  return response.json();
}

/**
 * Get Stockholm weather with current conditions and forecast
 */
async function getStockholmWeather(apiKey) {
  if (!apiKey) {
    throw new Error('OpenWeatherMap API key is required');
  }

  const [currentWeather, forecast] = await Promise.all([
    fetchCurrentWeather(apiKey),
    fetchForecast(apiKey)
  ]);

  // Process current weather
  const current = {
    temperature: Math.round(currentWeather.main.temp),
    feelsLike: Math.round(currentWeather.main.feels_like),
    tempMin: Math.round(currentWeather.main.temp_min),
    tempMax: Math.round(currentWeather.main.temp_max),
    humidity: currentWeather.main.humidity,
    pressure: currentWeather.main.pressure,
    windSpeed: Math.round(currentWeather.wind.speed * 3.6), // Convert m/s to km/h
    windDirection: getWindDirection(currentWeather.wind.deg),
    condition: currentWeather.weather[0].main,
    description: currentWeather.weather[0].description,
    conditionCode: currentWeather.weather[0].id,
    emoji: getWeatherEmoji(currentWeather.weather[0].id),
    sunrise: formatStockholmTime(currentWeather.sys.sunrise),
    sunset: formatStockholmTime(currentWeather.sys.sunset),
    visibility: Math.round(currentWeather.visibility / 1000), // Convert to km
    clouds: currentWeather.clouds.all
  };

  // Get today's hourly forecast (next 24 hours)
  const now = new Date();
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);

  const hourlyForecast = forecast.list
    .filter(item => {
      const itemDate = new Date(item.dt * 1000);
      return itemDate <= todayEnd;
    })
    .slice(0, 8) // Max 8 entries (24 hours / 3 hours)
    .map(item => ({
      time: formatStockholmTime(item.dt),
      temp: Math.round(item.main.temp),
      condition: item.weather[0].main,
      emoji: getWeatherEmoji(item.weather[0].id),
      precipitation: item.pop ? Math.round(item.pop * 100) : 0
    }));

  return {
    current,
    hourlyForecast,
    timestamp: new Date().toISOString()
  };
}

/**
 * Format weather data for plain text display
 */
function formatWeatherText(weatherData) {
  const { current, hourlyForecast } = weatherData;

  let text = `Stockholm Weather Report\n`;
  text += `========================\n\n`;
  text += `${current.emoji} ${current.condition} - ${current.description}\n\n`;
  text += `Temperature: ${current.temperature}C (feels like ${current.feelsLike}C)\n`;
  text += `High/Low: ${current.tempMax}C / ${current.tempMin}C\n`;
  text += `Humidity: ${current.humidity}%\n`;
  text += `Wind: ${current.windSpeed} km/h ${current.windDirection}\n`;
  text += `Visibility: ${current.visibility} km\n`;
  text += `Sunrise: ${current.sunrise} | Sunset: ${current.sunset}\n`;

  if (hourlyForecast.length > 0) {
    text += `\nToday's Forecast:\n`;
    hourlyForecast.forEach(hour => {
      text += `  ${hour.time}: ${hour.emoji} ${hour.temp}C`;
      if (hour.precipitation > 0) {
        text += ` (${hour.precipitation}% rain)`;
      }
      text += `\n`;
    });
  }

  return text;
}

/**
 * Format weather data as Slack blocks
 */
function formatWeatherBlocks(weatherData) {
  const { current, hourlyForecast } = weatherData;

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `${current.emoji} Stockholm Weather - ${new Date().toLocaleDateString('sv-SE')}`,
        emoji: true
      }
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${current.condition}* - ${current.description}`
      }
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*Temperature*\n${current.temperature}\u00b0C (feels like ${current.feelsLike}\u00b0C)`
        },
        {
          type: 'mrkdwn',
          text: `*High / Low*\n${current.tempMax}\u00b0C / ${current.tempMin}\u00b0C`
        },
        {
          type: 'mrkdwn',
          text: `*Humidity*\n${current.humidity}%`
        },
        {
          type: 'mrkdwn',
          text: `*Wind*\n${current.windSpeed} km/h ${current.windDirection}`
        },
        {
          type: 'mrkdwn',
          text: `*Sunrise*\n${current.sunrise}`
        },
        {
          type: 'mrkdwn',
          text: `*Sunset*\n${current.sunset}`
        }
      ]
    },
    {
      type: 'divider'
    }
  ];

  // Add hourly forecast if available
  if (hourlyForecast.length > 0) {
    let forecastText = '*Today\'s Forecast*\n';
    hourlyForecast.forEach(hour => {
      forecastText += `${hour.time} ${hour.emoji} ${hour.temp}\u00b0C`;
      if (hour.precipitation > 0) {
        forecastText += ` \ud83d\udca7${hour.precipitation}%`;
      }
      forecastText += '\n';
    });

    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: forecastText
      }
    });
  }

  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `Updated: ${new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Stockholm' })} | Data from OpenWeatherMap`
      }
    ]
  });

  return blocks;
}

module.exports = {
  getStockholmWeather,
  formatWeatherText,
  formatWeatherBlocks,
  STOCKHOLM_COORDS
};
