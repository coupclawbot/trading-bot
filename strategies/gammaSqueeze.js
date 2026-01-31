// Gamma Squeeze Early Detection Strategy
// Hypothesis: Coordinated gamma squeeze mentions on WSB predict multi-day momentum before mainstream detection

class GammaSqueezeStrategy {
  constructor(config = {}) {
    this.config = {
      // Signal detection
      gammaMentionThreshold: config.gammaMentionThreshold || 3, // Min "gamma" mentions/hour
      squeezeMentionThreshold: config.squeezeMentionThreshold || 2, // Min "squeeze" mentions/hour
      shortInterestThreshold: config.shortInterestThreshold || 0.20, // Min 20% short float
      
      // Entry criteria
      minMarketCap: config.minMarketCap || 1000000000, // $1B+ (avoid penny pumps)
      maxPreRun: config.maxPreRun || 0.30, // Max 30% already moved (not chasing)
      minVolumeSpike: config.minVolumeSpike || 3.0, // 3x average volume
      
      // Position management
      maxHoldingDays: config.maxHoldingDays || 5, // Squeezes are front-loaded
      takeProfitLevels: config.takeProfitLevels || [0.25, 0.50, 1.00], // Scale out at 25%, 50%, 100%
      stopLoss: config.stopLoss || -0.15, // Tight stops on failed squeezes
      
      // Risk
      maxPositionSize: config.maxPositionSize || 0.10, // 10% max per squeeze play
      maxConcurrent: config.maxConcurrent || 3, // Max 3 squeeze plays at once
      
      ...config
    };
    
    this.trades = [];
    this.activeSqueezes = new Map();
    this.historicalData = [];
  }

  // Detect gamma squeeze signals in Reddit posts
  detectSignal(posts, ticker) {
    const tickerPosts = posts.filter(p => 
      p.tickers && p.tickers.includes(ticker)
    );
    
    if (tickerPosts.length === 0) return null;
    
    // Count mentions of key terms
    let gammaMentions = 0;
    let squeezeMentions = 0;
    let shortMentions = 0;
    let optionMentions = 0;
    let callSweepMentions = 0;
    let coordinatedPosts = 0;
    
    const gammaKeywords = ['gamma', 'gamma ramp', 'ramp', 'option chain', 'max pain'];
    const squeezeKeywords = ['squeeze', 'short squeeze', 'tendie town', 'moon', 'rocket'];
    const shortKeywords = ['shorts', 'short interest', 'float', 'borrow', 'hedgies'];
    const optionKeywords = ['calls', 'options', 'call options', 'strike', 'expiry'];
    const coordinationIndicators = ['load up', 'all in', 'yolo', 'diamond hands', 'hold the line'];
    
    for (const post of tickerPosts) {
      const text = `${post.title} ${post.body || ''}`.toLowerCase();
      
      gammaKeywords.forEach(kw => {
        if (text.includes(kw.toLowerCase())) gammaMentions++;
      });
      
      squeezeKeywords.forEach(kw => {
        if (text.includes(kw.toLowerCase())) squeezeMentions++;
      });
      
      shortKeywords.forEach(kw => {
        if (text.includes(kw.toLowerCase())) shortMentions++;
      });
      
      optionKeywords.forEach(kw => {
        if (text.includes(kw.toLowerCase())) optionMentions++;
      });
      
      coordinationIndicators.forEach(kw => {
        if (text.includes(kw.toLowerCase())) coordinatedPosts++;
      });
      
      // Detect call sweep mentions
      if (text.includes('sweep') || text.includes('unusual whales') || text.includes('flow')) {
        callSweepMentions++;
      }
    }
    
    // Calculate velocity (posts per hour)
    const now = Date.now();
    const hourAgo = now - 3600000;
    const recentPosts = tickerPosts.filter(p => p.timestamp > hourAgo);
    const velocity = recentPosts.length;
    
    // Check for acceleration (more posts now than previous hour)
    const twoHoursAgo = now - 7200000;
    const previousPosts = tickerPosts.filter(p => 
      p.timestamp > twoHoursAgo && p.timestamp <= hourAgo
    );
    const acceleration = velocity / (previousPosts.length || 1);
    
    // Quality score (engagement ratio)
    const totalUpvotes = tickerPosts.reduce((sum, p) => sum + (p.upvotes || 0), 0);
    const totalComments = tickerPosts.reduce((sum, p) => sum + (p.comments || 0), 0);
    const quality = Math.min(1, (totalUpvotes / 1000) * 0.3 + (totalComments / 200) * 0.2 + 
      (coordinatedPosts / tickerPosts.length) * 0.5);
    
    return {
      ticker,
      gammaMentions,
      squeezeMentions,
      shortMentions,
      optionMentions,
      callSweepMentions,
      coordinatedPosts,
      totalPosts: tickerPosts.length,
      velocity,
      acceleration,
      quality,
      timestamp: now
    };
  }

  // Evaluate if signal meets entry criteria
  evaluateEntry(signal, marketData) {
    const data = marketData[signal.ticker];
    if (!data) return { pass: false, reason: 'No market data' };
    
    const checks = {
      // Must have gamma squeeze narrative (both terms)
      hasGammaNarrative: signal.gammaMentions >= this.config.gammaMentionThreshold &&
                         signal.squeezeMentions >= this.config.squeezeMentionThreshold,
      
      // Must have options interest
      hasOptionsInterest: signal.optionMentions >= 2,
      
      // Must show coordination
      hasCoordination: signal.coordinatedPosts >= 1 || signal.quality > 0.6,
      
      // Prefer acceleration
      hasAcceleration: signal.acceleration >= 1.5,
      
      // Volume confirmation
      volumeSpike: data.volumeVsAvg >= this.config.minVolumeSpike,
      
      // Avoid stocks that already ran
      notExtended: data.priceChange5d < this.config.maxPreRun,
      
      // Size filter
      sizeOk: data.marketCap >= this.config.minMarketCap,
      
      // Short interest check
      shortInterestOk: data.shortInterest >= this.config.shortInterestThreshold ||
                       signal.shortMentions >= 2,
      
      // Some velocity required
      minVelocity: signal.velocity >= 3
    };
    
    const failedChecks = Object.entries(checks)
      .filter(([_, pass]) => !pass)
      .map(([name, _]) => name);
    
    const score = Object.values(checks).filter(Boolean).length / Object.keys(checks).length;
    
    return {
      pass: failedChecks.length === 0,
      score,
      checks,
      failedChecks,
      signal,
      marketData: data
    };
  }

  // Generate trading decision
  generateTrade(evaluation) {
    if (!evaluation.pass) return null;
    
    const { signal, marketData } = evaluation;
    
    // Calculate confidence
    const confidence = this.calculateConfidence(signal, evaluation);
    
    // Position sizing based on confidence
    const positionSize = this.config.maxPositionSize * confidence;
    
    return {
      id: `squeeze_${signal.ticker}_${Date.now()}`,
      ticker: signal.ticker,
      type: 'LONG',
      entryPrice: marketData.price,
      targetPrices: [
        marketData.price * (1 + this.config.takeProfitLevels[0]),
        marketData.price * (1 + this.config.takeProfitLevels[1]),
        marketData.price * (1 + this.config.takeProfitLevels[2])
      ],
      stopPrice: marketData.price * (1 + this.config.stopLoss),
      positionSize,
      confidence,
      signal,
      entryTime: Date.now(),
      status: 'ACTIVE',
      scaleOutLevel: 0 // Track which TP level hit
    };
  }

  calculateConfidence(signal, evaluation) {
    let confidence = evaluation.score; // Base on check pass rate
    
    // Boost for strong signals
    if (signal.acceleration > 3) confidence += 0.1;
    if (signal.callSweepMentions > 0) confidence += 0.1;
    if (signal.quality > 0.8) confidence += 0.1;
    
    // Penalty for crowded trades
    if (this.activeSqueezes.size >= this.config.maxConcurrent) {
      confidence *= 0.8;
    }
    
    return Math.min(1, confidence);
  }

  // Manage open trades
  manageTrades(currentPrices) {
    const exits = [];
    
    for (const [id, trade] of this.activeSqueezes) {
      const currentPrice = currentPrices[trade.ticker];
      if (!currentPrice) continue;
      
      const pnlPercent = (currentPrice - trade.entryPrice) / trade.entryPrice;
      const daysHeld = (Date.now() - trade.entryTime) / (1000 * 60 * 60 * 24);
      
      // Check take profit levels (scale out)
      if (trade.scaleOutLevel < 3) {
        const nextTarget = trade.targetPrices[trade.scaleOutLevel];
        if (currentPrice >= nextTarget) {
          trade.scaleOutLevel++;
          exits.push({
            trade,
            action: 'SCALE_OUT',
            level: trade.scaleOutLevel,
            price: currentPrice,
            pnlPercent
          });
          
          // If fully scaled out, close trade
          if (trade.scaleOutLevel >= 3) {
            this.closeTrade(trade, currentPrice, 'SCALE_OUT_COMPLETE', pnlPercent);
            exits.push({ trade, action: 'CLOSE', reason: 'All targets hit' });
          }
        }
      }
      
      // Check stop loss
      if (currentPrice <= trade.stopPrice) {
        this.closeTrade(trade, currentPrice, 'STOP_LOSS', pnlPercent);
        exits.push({ trade, action: 'CLOSE', reason: 'Stop loss' });
        continue;
      }
      
      // Time stop (squeezes decay)
      if (daysHeld >= this.config.maxHoldingDays) {
        this.closeTrade(trade, currentPrice, 'TIME_STOP', pnlPercent);
        exits.push({ trade, action: 'CLOSE', reason: 'Max hold time' });
        continue;
      }
      
      // Momentum stall (not squeezing as expected)
      if (daysHeld >= 2 && pnlPercent < 0.05) {
        this.closeTrade(trade, currentPrice, 'MOMENTUM_STALL', pnlPercent);
        exits.push({ trade, action: 'CLOSE', reason: 'No squeeze momentum' });
        continue;
      }
    }
    
    return exits;
  }

  closeTrade(trade, exitPrice, reason, pnlPercent) {
    trade.status = 'CLOSED';
    trade.exitPrice = exitPrice;
    trade.exitReason = reason;
    trade.exitTime = Date.now();
    trade.pnlPercent = pnlPercent;
    trade.pnlDollars = (exitPrice - trade.entryPrice) * trade.shares;
    
    this.activeSqueezes.delete(trade.id);
    this.trades.push(trade);
  }

  // Backtest on historical data
  backtest(historicalReddit, historicalPrices) {
    console.log('Running Gamma Squeeze backtest...\n');
    
    const results = {
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      totalPnL: 0,
      trades: []
    };
    
    // Simulate day-by-day
    const days = Object.keys(historicalReddit).sort();
    
    for (const day of days) {
      const posts = historicalReddit[day];
      
      // Extract tickers mentioned
      const allTickers = new Set();
      posts.forEach(p => p.tickers?.forEach(t => allTickers.add(t)));
      
      // Check each ticker for signals
      for (const ticker of allTickers) {
        const signal = this.detectSignal(posts, ticker);
        if (!signal) continue;
        
        const marketData = this.getMockMarketData(ticker, day, historicalPrices);
        const evaluation = this.evaluateEntry(signal, { [ticker]: marketData });
        
        if (evaluation.pass) {
          const trade = this.generateTrade(evaluation);
          if (trade) {
            // Simulate trade outcome
            const outcome = this.simulateOutcome(trade, day, historicalPrices);
            results.trades.push(outcome);
            
            if (outcome.pnlPercent > 0) results.winningTrades++;
            else results.losingTrades++;
            results.totalPnL += outcome.pnlDollars;
          }
        }
      }
    }
    
    results.totalTrades = results.trades.length;
    this.printBacktestResults(results);
    return results;
  }

  simulateOutcome(trade, entryDay, prices) {
    // Look up next 5 days of price action
    const ticker = trade.ticker;
    let exitDay = entryDay;
    let exitPrice = trade.entryPrice;
    let reason = 'TIME_STOP';
    
    // Simulate holding period
    for (let i = 1; i <= 5; i++) {
      const day = this.addDays(entryDay, i);
      const priceData = prices[day]?.[ticker];
      
      if (!priceData) continue;
      
      // Check targets
      if (priceData.high >= trade.targetPrices[2]) {
        exitPrice = trade.targetPrices[2];
        exitDay = day;
        reason = 'TARGET_3';
        break;
      }
      if (priceData.high >= trade.targetPrices[1]) {
        exitPrice = trade.targetPrices[1];
        exitDay = day;
        reason = 'TARGET_2';
        break;
      }
      if (priceData.high >= trade.targetPrices[0]) {
        exitPrice = trade.targetPrices[0];
        exitDay = day;
        reason = 'TARGET_1';
        // Continue holding for more, but track
        continue;
      }
      
      // Check stop
      if (priceData.low <= trade.stopPrice) {
        exitPrice = trade.stopPrice;
        exitDay = day;
        reason = 'STOP_LOSS';
        break;
      }
    }
    
    const pnlPercent = (exitPrice - trade.entryPrice) / trade.entryPrice;
    const positionValue = 10000 * trade.positionSize; // $10k test portfolio
    const pnlDollars = positionValue * pnlPercent;
    
    return {
      ...trade,
      exitDay,
      exitPrice,
      exitReason: reason,
      pnlPercent,
      pnlDollars,
      holdingDays: this.dayDiff(entryDay, exitDay)
    };
  }

  printBacktestResults(results) {
    console.log('======================================');
    console.log('     GAMMA SQUEEZE BACKTEST RESULTS');
    console.log('======================================\n');
    console.log(`Total Trades: ${results.totalTrades}`);
    console.log(`Win Rate: ${((results.winningTrades / results.totalTrades) * 100).toFixed(1)}%`);
    console.log(`Avg P&L per Trade: $${(results.totalPnL / results.totalTrades).toFixed(2)}`);
    console.log(`Total Return: $${results.totalPnL.toFixed(2)}`);
    console.log(`\nBreakdown:`);
    console.log(`  Winners: ${results.winningTrades} trades`);
    console.log(`  Losers: ${results.losingTrades} trades`);
    
    // Exit reason analysis
    const exits = results.trades.reduce((acc, t) => {
      acc[t.exitReason] = (acc[t.exitReason] || 0) + 1;
      return acc;
    }, {});
    
    console.log(`\nExit Reasons:`);
    Object.entries(exits).forEach(([reason, count]) => {
      console.log(`  ${reason}: ${count}`);
    });
    
    // Best and worst
    if (results.trades.length > 0) {
      const sorted = results.trades.sort((a, b) => b.pnlPercent - a.pnlPercent);
      console.log(`\nBest Trade: +${(sorted[0].pnlPercent * 100).toFixed(1)}% (${sorted[0].ticker})`);
      console.log(`Worst Trade: ${(sorted[sorted.length - 1].pnlPercent * 100).toFixed(1)}% (${sorted[sorted.length - 1].ticker})`);
    }
    console.log('\n======================================\n');
  }

  // Helper functions
  getMockMarketData(ticker, day, prices) {
    // Mock data for testing (replace with real historical data)
    const basePrices = {
      'GME': 45, 'AMC': 12, 'BB': 8, 'BBBY': 15, 'PLTR': 22,
      'TSLA': 240, 'NVDA': 875, 'AMD': 168, 'AAPL': 190, 'MSFT': 415
    };
    
    const base = basePrices[ticker] || 50;
    const variance = (Math.random() - 0.5) * 0.2; // ±10%
    
    return {
      ticker,
      price: base * (1 + variance),
      volumeVsAvg: 2 + Math.random() * 5,
      priceChange5d: Math.random() * 0.25,
      marketCap: 5000000000 + Math.random() * 50000000000,
      shortInterest: 0.15 + Math.random() * 0.25
    };
  }

  addDays(dateStr, days) {
    const date = new Date(dateStr);
    date.setDate(date.getDate() + days);
    return date.toISOString().split('T')[0];
  }

  dayDiff(start, end) {
    const a = new Date(start);
    const b = new Date(end);
    return Math.floor((b - a) / (1000 * 60 * 60 * 24));
  }
}

module.exports = GammaSqueezeStrategy;
