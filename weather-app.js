/**
 * Stockholm Weather Notification Slack App
 * Sends daily weather updates and supports on-demand weather queries
 */

require('dotenv').config();

const { App } = require('@slack/bolt');
const { getStockholmWeather, formatWeatherBlocks, formatWeatherText } = require('./weather-service');

console.log('Stockholm Weather Notification App');
console.log('==================================');

// Configuration
const WEATHER_CHANNEL_ID = process.env.WEATHER_CHANNEL_ID;
const OPENWEATHER_API_KEY = process.env.OPENWEATHER_API_KEY;
const NOTIFICATION_HOUR = parseInt(process.env.WEATHER_NOTIFICATION_HOUR || '7', 10);
const NOTIFICATION_MINUTE = parseInt(process.env.WEATHER_NOTIFICATION_MINUTE || '0', 10);

// Initialize Slack app with Socket Mode
const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN,
  logLevel: process.env.LOG_LEVEL || 'INFO'
});

console.log('Slack Bolt app initialized for weather notifications');

/**
 * Send weather notification to configured channel
 */
async function sendWeatherNotification(client) {
  if (!WEATHER_CHANNEL_ID) {
    console.warn('WEATHER_CHANNEL_ID not configured, skipping notification');
    return;
  }

  if (!OPENWEATHER_API_KEY) {
    console.error('OPENWEATHER_API_KEY not configured');
    return;
  }

  try {
    console.log('Fetching Stockholm weather data...');
    const weatherData = await getStockholmWeather(OPENWEATHER_API_KEY);
    const blocks = formatWeatherBlocks(weatherData);

    await client.chat.postMessage({
      channel: WEATHER_CHANNEL_ID,
      text: `Stockholm Weather: ${weatherData.current.temperature}C, ${weatherData.current.condition}`,
      blocks: blocks
    });

    console.log(`Weather notification sent to channel ${WEATHER_CHANNEL_ID}`);
  } catch (error) {
    console.error('Failed to send weather notification:', error.message);
  }
}

/**
 * Calculate milliseconds until next scheduled time in Stockholm timezone
 */
function msUntilNextScheduledTime(hour, minute) {
  const now = new Date();

  // Get current time in Stockholm
  const stockholmTime = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Stockholm' }));
  const stockholmHour = stockholmTime.getHours();
  const stockholmMinute = stockholmTime.getMinutes();

  // Calculate target time today
  const targetToday = new Date(stockholmTime);
  targetToday.setHours(hour, minute, 0, 0);

  // If target time has passed today, schedule for tomorrow
  let targetTime = targetToday;
  if (stockholmHour > hour || (stockholmHour === hour && stockholmMinute >= minute)) {
    targetTime = new Date(targetToday);
    targetTime.setDate(targetTime.getDate() + 1);
  }

  // Calculate the difference accounting for timezone offset
  const diffInStockholm = targetTime - stockholmTime;
  return diffInStockholm;
}

/**
 * Schedule daily weather notifications
 */
function scheduleWeatherNotifications(client) {
  const scheduleNext = () => {
    const msUntilNext = msUntilNextScheduledTime(NOTIFICATION_HOUR, NOTIFICATION_MINUTE);
    const hoursUntil = Math.round(msUntilNext / (1000 * 60 * 60) * 10) / 10;

    console.log(`Next weather notification scheduled in ${hoursUntil} hours (${NOTIFICATION_HOUR}:${String(NOTIFICATION_MINUTE).padStart(2, '0')} Stockholm time)`);

    setTimeout(async () => {
      await sendWeatherNotification(client);
      // Schedule next notification
      scheduleNext();
    }, msUntilNext);
  };

  scheduleNext();
}

// Slack Workflow Function: stockholm_weather
app.event('function_executed', async ({ event, client }) => {
  console.log('function_executed event received');

  if (event.function.callback_id === 'stockholm_weather') {
    console.log('Stockholm weather function triggered');

    try {
      if (!OPENWEATHER_API_KEY) {
        await client.functions.completeError({
          function_execution_id: event.function.function_execution_id,
          error: 'OpenWeatherMap API key not configured'
        });
        return;
      }

      const weatherData = await getStockholmWeather(OPENWEATHER_API_KEY);

      const outputs = {
        temperature: `${weatherData.current.temperature}`,
        feels_like: `${weatherData.current.feelsLike}`,
        condition: weatherData.current.condition,
        description: weatherData.current.description,
        humidity: `${weatherData.current.humidity}`,
        wind_speed: `${weatherData.current.windSpeed}`,
        wind_direction: weatherData.current.windDirection,
        sunrise: weatherData.current.sunrise,
        sunset: weatherData.current.sunset,
        full_report: formatWeatherText(weatherData),
        timestamp: weatherData.timestamp
      };

      await client.functions.completeSuccess({
        function_execution_id: event.function.function_execution_id,
        outputs: outputs
      });

      console.log('Stockholm weather function completed successfully');
    } catch (error) {
      console.error('Stockholm weather function error:', error.message);

      await client.functions.completeError({
        function_execution_id: event.function.function_execution_id,
        error: `Failed to fetch weather: ${error.message}`
      });
    }
  }
});

// Backup direct function handler
app.function('stockholm_weather', async ({ complete, fail }) => {
  console.log('Direct stockholm_weather function handler triggered');

  try {
    if (!OPENWEATHER_API_KEY) {
      await fail({ error: 'OpenWeatherMap API key not configured' });
      return;
    }

    const weatherData = await getStockholmWeather(OPENWEATHER_API_KEY);

    const outputs = {
      temperature: `${weatherData.current.temperature}`,
      feels_like: `${weatherData.current.feelsLike}`,
      condition: weatherData.current.condition,
      description: weatherData.current.description,
      humidity: `${weatherData.current.humidity}`,
      wind_speed: `${weatherData.current.windSpeed}`,
      wind_direction: weatherData.current.windDirection,
      sunrise: weatherData.current.sunrise,
      sunset: weatherData.current.sunset,
      full_report: formatWeatherText(weatherData),
      timestamp: weatherData.timestamp
    };

    await complete({ outputs });
    console.log('Direct function completed successfully');
  } catch (error) {
    console.error('Direct function error:', error.message);
    await fail({ error: `Failed to fetch weather: ${error.message}` });
  }
});

// Slash command: /stockholm-weather
app.command('/stockholm-weather', async ({ command, ack, respond }) => {
  await ack();

  console.log(`/stockholm-weather command from user ${command.user_id}`);

  try {
    if (!OPENWEATHER_API_KEY) {
      await respond({
        text: 'Weather service not configured. Please set OPENWEATHER_API_KEY.',
        response_type: 'ephemeral'
      });
      return;
    }

    const weatherData = await getStockholmWeather(OPENWEATHER_API_KEY);
    const blocks = formatWeatherBlocks(weatherData);

    await respond({
      text: `Stockholm Weather: ${weatherData.current.temperature}C, ${weatherData.current.condition}`,
      blocks: blocks,
      response_type: 'in_channel'
    });
  } catch (error) {
    console.error('Slash command error:', error.message);
    await respond({
      text: `Failed to fetch weather: ${error.message}`,
      response_type: 'ephemeral'
    });
  }
});

// Message triggers: "stockholm weather" or "vader"
app.message(/stockholm weather|väder|vader/i, async ({ message, say }) => {
  console.log(`Weather message trigger from user ${message.user}`);

  try {
    if (!OPENWEATHER_API_KEY) {
      await say('Weather service not configured. Please set OPENWEATHER_API_KEY.');
      return;
    }

    const weatherData = await getStockholmWeather(OPENWEATHER_API_KEY);
    const blocks = formatWeatherBlocks(weatherData);

    await say({
      text: `Stockholm Weather: ${weatherData.current.temperature}C, ${weatherData.current.condition}`,
      blocks: blocks
    });
  } catch (error) {
    console.error('Message trigger error:', error.message);
    await say(`Failed to fetch weather: ${error.message}`);
  }
});

// Test connectivity
app.message('weather ping', async ({ say }) => {
  console.log('Weather ping received');
  await say('Stockholm Weather App is running! Try saying "stockholm weather" or use /stockholm-weather');
});

// Global error handler
app.error(async (error) => {
  console.error('App error:', error);
});

// Start the app
(async () => {
  try {
    await app.start();

    console.log('');
    console.log('Stockholm Weather App is running!');
    console.log('');
    console.log('Features:');
    console.log('  - Daily notifications at ' + NOTIFICATION_HOUR + ':' + String(NOTIFICATION_MINUTE).padStart(2, '0') + ' Stockholm time');
    console.log('  - Slash command: /stockholm-weather');
    console.log('  - Message triggers: "stockholm weather" or "vader"');
    console.log('  - Workflow function: stockholm_weather');
    console.log('');

    // Start scheduled notifications
    if (WEATHER_CHANNEL_ID) {
      scheduleWeatherNotifications(app.client);
      console.log(`Notifications will be sent to channel: ${WEATHER_CHANNEL_ID}`);
    } else {
      console.log('WEATHER_CHANNEL_ID not set - scheduled notifications disabled');
    }

    if (!OPENWEATHER_API_KEY) {
      console.warn('OPENWEATHER_API_KEY not set - weather fetching will fail');
    }

  } catch (error) {
    console.error('Failed to start weather app:', error);
    process.exit(1);
  }
})();
