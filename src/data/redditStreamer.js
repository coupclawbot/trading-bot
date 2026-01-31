// Reddit Data Streamer for WSB Sentiment Analysis
// Handles rate limiting, caching, ticker extraction

const EventEmitter = require('events');

class RedditStreamer extends EventEmitter {
  constructor(subreddits = ['wallstreetbets', 'stocks', 'investing']) {
    super();
    this.subreddits = subreddits;
    this.cache = new Map();
    this.lastFetch = 0;
    this.minInterval = 2000; // 2 seconds between requests (rate limit respect)
    this.isRunning = false;
  }

  // Extract stock tickers from text
  extractTickers(text) {
    const tickerPattern = /\b([A-Z]{1,5})\b/g;
    const commonWords = ['A', 'I', 'FOR', 'THE', 'AND', 'BUT', 'NOT', 'ARE', 'WAS', 'ALL', 'ANY', 'CAN', 'HAS', 'HAD', 'HER', 'HIM', 'HIS', 'HOW', 'ITS', 'MAY', 'NEW', 'NOW', 'OLD', 'SEE', 'TWO', 'WAY', 'WHO', 'BOY', 'DID', 'GET', 'USE', 'MAN', 'OUT', 'DAY', 'EAT', 'CAR', 'EYE', 'GAS', 'GOT', 'LET', 'LOT', 'NOT', 'PUT', 'RUN', 'SAY', 'SHE', 'TOO', 'TRY', 'YES', 'YET', 'DD', 'CEO', 'FUD', 'FOMO', 'YOLO', 'HODL', 'TLDR', 'IMO', 'IMO', 'ATH', 'IPO', 'EPS', 'ETF', 'RE', 'BE', 'WE', 'ME', 'GO', 'UP', 'SO', 'IF', 'MY', 'DO', 'NO', 'HE', 'BY', 'OR', 'ON', 'AT', 'TO', 'IT', 'AS', 'OF', 'AN', 'IN', 'IS', 'US'];
    
    const matches = text.match(tickerPattern) || [];
    const tickers = matches.filter(t => 
      t.length >= 1 && 
      t.length <= 5 && 
      !commonWords.includes(t) &&
      !/\d/.test(t) // No numbers in ticker
    );
    
    return [...new Set(tickers)]; // Remove duplicates
  }

  // Basic sentiment analysis (rule-based)
  analyzeSentiment(text) {
    const bullishWords = ['moon', 'rocket', 'tendies', 'bull', 'calls', 'long', 'buy', 'squeeze', 'gamma', 'tendie', 'printer', 'tendie town', 'tendietown'];
    const bearishWords = ['bear', 'puts', 'short', 'crash', 'dump', 'sell', 'bubble', 'rugpull', 'bagholder', 'inverse'];
    const sarcasmIndicators = ['/s', 'surely', 'definitely', 'totally', 'obviously'];
    
    const lowerText = text.toLowerCase();
    const words = lowerText.split(/\s+/);
    
    let bullishCount = 0;
    let bearishCount = 0;
    let sarcasmScore = 0;
    
    words.forEach(word => {
      if (bullishWords.some(bw => word.includes(bw))) bullishCount++;
      if (bearishWords.some(bw => word.includes(bw))) bearishCount++;
    });
    
    sarcasmIndicators.forEach(si => {
      if (lowerText.includes(si)) sarcasmScore += 0.3;
    });
    
    // Calculate raw sentiment
    const totalSentiment = bullishCount + bearishCount;
    if (totalSentiment === 0) return { score: 0, confidence: 0.1 };
    
    let score = (bullishCount - bearishCount) / totalSentiment;
    
    // Adjust for sarcasm (invert if strong sarcasm detected)
    if (sarcasmScore > 0.5) {
      score = -score * 0.8; // Invert but reduce magnitude
    }
    
    // Confidence based on volume of sentiment words
    const confidence = Math.min(0.95, totalSentiment / 10 + 0.3);
    
    return { score, confidence, bullishCount, bearishCount, sarcasmScore };
  }

  // Calculate mention velocity (posts per hour)
  calculateVelocity(ticker, mentions) {
    const now = Date.now();
    const hourAgo = now - 3600000;
    
    const recentMentions = mentions.filter(m => m.timestamp > hourAgo);
    const previousMentions = mentions.filter(m => 
      m.timestamp > hourAgo - 3600000 && 
      m.timestamp <= hourAgo
    );
    
    const currentRate = recentMentions.length;
    const previousRate = previousMentions.length || 1; // Avoid div by zero
    
    return {
      current: currentRate,
      previous: previousRate,
      acceleration: currentRate / previousRate
    };
  }

  // Mock data for development (will be replaced with real API)
  async fetchMockData() {
    // Simulate WSB posts
    const mockPosts = [
      {
        id: 'post_001',
        title: 'GME about to moon again, gamma ramp loaded',
        body: 'Holding 500 shares. Short interest still high. This could squeeze to 500.',
        author: 'wsb_ape_99',
        upvotes: 2450,
        comments: 340,
        timestamp: Date.now() - 1000 * 60 * 15, // 15 min ago
        subreddit: 'wallstreetbets'
      },
      {
        id: 'post_002', 
        title: 'TSLA puts printing tendies',
        body: 'Elon tweeted something dumb again. Shorting into earnings.',
        author: 'bear_gang',
        upvotes: 890,
        comments: 120,
        timestamp: Date.now() - 1000 * 60 * 45,
        subreddit: 'wallstreetbets'
      },
      {
        id: 'post_003',
        title: 'AMD calls for earnings play',
        body: 'Datacenter growth should beat. $200c 2 weeks out.',
        author: 'tech_theta',
        upvotes: 120,
        comments: 45,
        timestamp: Date.now() - 1000 * 60 * 90,
        subreddit: 'wallstreetbets'
      }
    ];

    return mockPosts;
  }

  // Main processing loop
  async processPosts(posts) {
    const signals = [];
    
    for (const post of posts) {
      const fullText = `${post.title} ${post.body || ''}`;
      const tickers = this.extractTickers(fullText);
      const sentiment = this.analyzeSentiment(fullText);
      
      // Quality score based on engagement
      const quality = Math.min(1, (post.upvotes / 1000) * 0.5 + (post.comments / 100) * 0.3);
      
      for (const ticker of tickers) {
        // Update cache
        if (!this.cache.has(ticker)) {
          this.cache.set(ticker, { mentions: [], sentimentHistory: [] });
        }
        
        const tickerData = this.cache.get(ticker);
        tickerData.mentions.push({
          postId: post.id,
          timestamp: post.timestamp,
          subreddit: post.subreddit
        });
        
        tickerData.sentimentHistory.push({
          timestamp: post.timestamp,
          score: sentiment.score,
          confidence: sentiment.confidence
        });
        
        // Clean old data (keep last 24 hours)
        const dayAgo = Date.now() - 86400000;
        tickerData.mentions = tickerData.mentions.filter(m => m.timestamp > dayAgo);
        tickerData.sentimentHistory = tickerData.sentimentHistory.filter(s => s.timestamp > dayAgo);
        
        // Calculate velocity
        const velocity = this.calculateVelocity(ticker, tickerData.mentions);
        
        // Aggregate sentiment
        const recentSentiments = tickerData.sentimentHistory.slice(-10);
        const avgSentiment = recentSentiments.reduce((a, s) => a + s.score, 0) / recentSentiments.length;
        
        signals.push({
          ticker,
          post,
          sentiment: {
            current: sentiment,
            average: avgSentiment,
            history: recentSentiments
          },
          velocity,
          quality,
          timestamp: Date.now()
        });
      }
    }
    
    return signals;
  }

  // Start streaming (with mock data for now)
  async start() {
    if (this.isRunning) return;
    this.isRunning = true;
    
    console.log('WSB Reddit Streamer starting...');
    
    // Main loop
    while (this.isRunning) {
      try {
        // Fetch data (mock for now, real API later)
        const posts = await this.fetchMockData();
        const signals = await this.processPosts(posts);
        
        // Emit signals
        for (const signal of signals) {
          this.emit('signal', signal);
        }
        
        // Emit aggregate summary
        this.emit('summary', {
          timestamp: Date.now(),
          signalsCount: signals.length,
          topTickers: this.getTopTickers(10)
        });
        
        // Wait before next fetch
        await this.sleep(this.minInterval);
        
      } catch (error) {
        console.error('Streamer error:', error);
        this.emit('error', error);
        await this.sleep(5000); // Longer wait on error
      }
    }
  }

  // Get top tickers by mention count
  getTopTickers(limit = 10) {
    const sorted = [...this.cache.entries()]
      .sort((a, b) => b[1].mentions.length - a[1].mentions.length)
      .slice(0, limit)
      .map(([ticker, data]) => ({
        ticker,
        mentions: data.mentions.length,
        avgSentiment: data.sentimentHistory.reduce((a, s) => a + s.score, 0) / data.sentimentHistory.length
      }));
    
    return sorted;
  }

  stop() {
    this.isRunning = false;
    console.log('WSB Reddit Streamer stopped');
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = RedditStreamer;
