// Debug version of backtest to see why no trades

const GammaSqueezeStrategy = require('../strategies/gammaSqueeze');

// Simplified test - just one day of data
const testDate = '2024-01-20';

// High quality GME squeeze posts
const posts = [
  {
    id: 'test_1',
    title: 'GME gamma ramp analysis - why 45C calls are max pain',
    body: 'Looking at the option chain, 45C calls have massive open interest. Shorts are defending here. Short interest at 38%. Loading call options at 45 strike.',
    tickers: ['GME'],
    upvotes: 8500,
    comments: 1200,
    timestamp: Date.now() - 1000 * 60 * 15, // 15 min ago
    subreddit: 'wallstreetbets'
  },
  {
    id: 'test_2', 
    title: 'Shorts havent covered GME - borrow rate at 95%',
    body: 'ORTEX data shows shorts are underwater. Buying more calls. Gamma squeeze imminent.',
    tickers: ['GME'],
    upvotes: 6200,
    comments: 800,
    timestamp: Date.now() - 1000 * 60 * 30, // 30 min ago
    subreddit: 'wallstreetbets'
  },
  {
    id: 'test_3',
    title: 'GME call sweep detected - whales loading 45C calls',
    body: 'Unusual whales flow shows big money buying call options. MM delta hedge will create feedback loop.',
    tickers: ['GME'],
    upvotes: 7800,
    comments: 950,
    timestamp: Date.now() - 1000 * 60 * 45, // 45 min ago
    subreddit: 'wallstreetbets'
  },
  {
    id: 'test_4',
    title: 'Im all in GME calls - diamond hands only',
    body: 'Shorts are trapped. Bought 50 calls at 45 strike. Gamma squeeze ready to pop.',
    tickers: ['GME'],
    upvotes: 12000,
    comments: 2100,
    timestamp: Date.now() - 1000 * 60 * 10, // 10 min ago
    subreddit: 'wallstreetbets'
  }
];

// Market data
const marketData = {
  GME: {
    price: 42.50,
    volumeVsAvg: 5.2,
    priceChange5d: 0.08,
    marketCap: 12000000000,
    shortInterest: 0.38
  }
};

// Initialize with known config
const strategy = new GammaSqueezeStrategy({
  gammaMentionThreshold: 2,
  squeezeMentionThreshold: 1,
  shortInterestThreshold: 0.20,
  minVolumeSpike: 3.0,
  maxPreRun: 0.20,
  minMarketCap: 1000000000
});

console.log('=== DEBUG: Testing Signal Detection ===\n');

// Detect signal
const signal = strategy.detectSignal(posts, 'GME');
console.log('Detected signal:', JSON.stringify(signal, null, 2));

// Evaluate entry
console.log('\n=== Evaluating Entry ===\n');
const evaluation = strategy.evaluateEntry(signal, marketData);
console.log('Evaluation:', JSON.stringify(evaluation, null, 2));

// Check each criteria
console.log('\n=== Criteria Breakdown ===');
console.log('Has Gamma Narrative:', signal.gammaMentions >= 2 && signal.squeezeMentions >= 1);
console.log('  - Gamma mentions:', signal.gammaMentions, '(need >= 2)');
console.log('  - Squeeze mentions:', signal.squeezeMentions, '(need >= 1)');

console.log('Has Options Interest:', signal.optionMentions >= 2);
console.log('  - Option mentions:', signal.optionMentions, '(need >= 2)');

console.log('Has Coordination:', signal.coordinatedPosts >= 1 || signal.quality > 0.6);
console.log('  - Coordinated posts:', signal.coordinatedPosts, '(need >= 1)');
console.log('  - Quality:', signal.quality.toFixed(2), '(need > 0.6)');

console.log('Has Acceleration:', signal.acceleration >= 1.5);
console.log('  - Acceleration:', signal.acceleration.toFixed(2), '(need >= 1.5)');

console.log('Volume Spike:', marketData.GME.volumeVsAvg >= 3.0);
console.log('  - Volume vs Avg:', marketData.GME.volumeVsAvg, '(need >= 3.0)');

console.log('Not Extended:', marketData.GME.priceChange5d < 0.20);
console.log('  - 5d change:', marketData.GME.priceChange5d, '(need < 0.2)');

console.log('Size OK:', marketData.GME.marketCap >= 1000000000);
console.log('  - Market cap:', marketData.GME.marketCap, '(need >= 1B)');

console.log('Short Interest OK:', marketData.GME.shortInterest >= 0.20 || signal.shortMentions >= 2);
console.log('  - Short interest:', marketData.GME.shortInterest, '(need >= 0.2)');
console.log('  - Short mentions:', signal.shortMentions, '(need >= 2)');

console.log('Min Velocity:', signal.velocity >= 3);
console.log('  - Velocity:', signal.velocity, '(need >= 3)');

console.log('\n=== FINAL ===');
console.log('All criteria passed:', evaluation.pass);
if (evaluation.pass) {
  console.log('Trade would be generated!');
} else {
  console.log('Failed checks:', evaluation.failedChecks);
}
