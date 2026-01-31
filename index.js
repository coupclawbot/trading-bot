#!/usr/bin/env node

// WSB Sentiment Trading Bot - CLI Entry Point
// Usage: node index.js [--capital 100000] [--duration 60]

const WSBTradingBot = require('./src/bot');

// Parse CLI args
const args = process.argv.slice(2);
const config = {
  initialCapital: 100000,
  duration: 60, // Run for 60 minutes
  checkInterval: 60000 // Check every minute
};

for (let i = 0; i < args.length; i += 2) {
  const key = args[i].replace('--', '');
  const value = args[i + 1];
  if (value) {
    config[key] = key === 'capital' || key === 'duration' ? parseInt(value) : value;
  }
}

console.log(`
╔════════════════════════════════════════════════╗
║     🦞 WSB Sentiment Trading Bot v0.1.0      ║
╚════════════════════════════════════════════════╝
Configuration:
• Initial Capital: $${config.initialCapital.toLocaleString()}
• Duration: ${config.duration} minutes
• Signal Engine: Sentiment + Momentum
• Trading: Paper (simulated)

Starting...
`);

const bot = new WSBTradingBot(config);

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n\nReceived SIGINT, shutting down gracefully...');
  bot.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n\nReceived SIGTERM, shutting down gracefully...');
  bot.stop();
  process.exit(0);
});

// Start bot
bot.start();

// Auto-stop after duration
if (config.duration > 0) {
  setTimeout(() => {
    console.log(`\n\n⏱️  Duration limit reached (${config.duration} minutes)`);
    bot.stop();
    process.exit(0);
  }, config.duration * 60 * 1000);
}
