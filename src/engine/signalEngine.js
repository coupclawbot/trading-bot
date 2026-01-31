// Signal Generation Engine
// Combines sentiment, technicals, and risk into actionable signals

class SignalEngine {
  constructor(config = {}) {
    this.config = {
      // Sentiment thresholds
      minSentiment: config.minSentiment || 0.6,
      maxSentimentShort: config.maxSentimentShort || -0.6,
      euphoriaThreshold: config.euphoriaThreshold || 0.9,
      
      // Technical thresholds
      maxRSI: config.maxRSI || 70,
      minRSILong: config.minRSILong || 30,
      minVolumeSpike: config.minVolumeSpike || 2.0,
      
      // Position sizing
      maxPositionSize: config.maxPositionSize || 0.05, // 5% of portfolio
      minScore: config.minScore || 0.75,
      
      // Risk
      maxDrawdown: config.maxDrawdown || 0.15,
      stopLoss: config.stopLoss || 0.08,
      takeProfit: config.takeProfit || 0.20,
      
      ...config
    };
    
    this.signalHistory = [];
    this.activeSignals = new Map();
  }

  // Calculate composite signal score
  calculateScore(signal) {
    const weights = {
      sentiment: 0.30,
      velocity: 0.25,
      quality: 0.20,
      technical: 0.15,
      risk: 0.10
    };
    
    // Sentiment component (0-1)
    const sentimentScore = Math.abs(signal.sentiment?.current?.score || 0);
    
    // Velocity component (mention acceleration)
    const velocityScore = Math.min(1, signal.velocity?.acceleration * 0.3);
    
    // Quality component (post engagement)
    const qualityScore = signal.quality || 0.5;
    
    // Technical component (mock for now, will integrate real data)
    const technicalScore = this.mockTechnicalScore(signal.ticker);
    
    // Risk component (inverse of risk)
    const riskScore = 1 - this.calculateRisk(signal);
    
    const composite = 
      sentimentScore * weights.sentiment +
      velocityScore * weights.velocity +
      qualityScore * weights.quality +
      technicalScore * weights.technical +
      riskScore * weights.risk;
    
    return {
      total: composite,
      components: {
        sentiment: sentimentScore,
        velocity: velocityScore,
        quality: qualityScore,
        technical: technicalScore,
        risk: riskScore
      }
    };
  }

  // Mock technical score (replace with real data feed)
  mockTechnicalScore(ticker) {
    // In production: fetch RSI, MACD, volume from market data API
    const mockData = {
      'GME': { rsi: 65, volumeSpike: 3.5 },
      'TSLA': { rsi: 72, volumeSpike: 1.8 },
      'AMD': { rsi: 58, volumeSpike: 2.2 },
      'NVDA': { rsi: 75, volumeSpike: 1.5 },
      'AAPL': { rsi: 55, volumeSpike: 1.2 }
    };
    
    const data = mockData[ticker] || { rsi: 50, volumeSpike: 1.0 };
    
    // Score based on momentum but not overbought
    if (data.rsi > 80) return 0.3; // Overbought
    if (data.rsi > 70) return 0.5; // Getting hot
    if (data.rsi > 50 && data.volumeSpike > 2) return 0.8; // Good momentum
    if (data.rsi < 30) return 0.7; // Oversold bounce potential
    
    return 0.5;
  }

  // Calculate risk score for position sizing
  calculateRisk(signal) {
    const factors = {
      // Higher mention velocity = higher volatility risk
      velocityRisk: Math.min(1, signal.velocity?.acceleration * 0.2),
      
      // Low quality posts = higher noise risk  
      qualityRisk: 1 - (signal.quality || 0.5),
      
      // Extreme sentiment = reversal risk
      sentimentExtreme: Math.abs(signal.sentiment?.current?.score || 0) > 0.9 ? 0.3 : 0,
      
      // Unknown ticker = higher risk
      unknownTicker: signal.ticker.length < 2 || signal.ticker.length > 4 ? 0.2 : 0
    };
    
    return Object.values(factors).reduce((a, b) => a + b, 0) / 4;
  }

  // Generate trading signal
  generateSignal(redditSignal) {
    const score = this.calculateScore(redditSignal);
    
    // Determine direction
    const sentiment = redditSignal.sentiment?.current?.score || 0;
    const isEuphoria = Math.abs(sentiment) > this.config.euphoriaThreshold;
    
    let direction;
    if (sentiment > this.config.minSentiment && !isEuphoria) {
      direction = 'LONG';
    } else if (isEuphoria && sentiment > 0) {
      direction = 'SHORT'; // Inverse WSB on extreme euphoria
    } else if (sentiment < this.config.maxSentimentShort) {
      direction = 'SHORT';
    } else {
      direction = 'NEUTRAL';
    }
    
    // Check if signal passes threshold
    if (score.total < this.config.minScore) {
      return null;
    }
    
    // Check technicals
    const technical = this.mockTechnicalScore(redditSignal.ticker);
    if (direction === 'LONG' && technical < 0.5) {
      return null; // Poor technicals, skip
    }
    
    // Calculate position size
    const positionSize = this.calculatePositionSize(score.total, redditSignal);
    
    const signal = {
      id: `${redditSignal.ticker}_${Date.now()}`,
      ticker: redditSignal.ticker,
      direction,
      score: score.total,
      scoreComponents: score.components,
      entryPrice: null, // Will be filled on execution
      targetPrice: null,
      stopPrice: null,
      positionSize,
      timestamp: Date.now(),
      source: redditSignal,
      status: 'PENDING'
    };
    
    this.signalHistory.push(signal);
    this.activeSignals.set(signal.id, signal);
    
    return signal;
  }

  // Calculate position size based on confidence and risk
  calculatePositionSize(score, signal) {
    const baseSize = this.config.maxPositionSize;
    const confidenceMultiplier = score; // 0.75-1.0
    const riskAdjustment = 1 - this.calculateRisk(signal);
    
    return baseSize * confidenceMultiplier * riskAdjustment;
  }

  // Update signal with execution details
  executeSignal(signalId, entryPrice) {
    const signal = this.activeSignals.get(signalId);
    if (!signal) return null;
    
    signal.entryPrice = entryPrice;
    signal.status = 'ACTIVE';
    
    if (signal.direction === 'LONG') {
      signal.targetPrice = entryPrice * (1 + this.config.takeProfit);
      signal.stopPrice = entryPrice * (1 - this.config.stopLoss);
    } else {
      signal.targetPrice = entryPrice * (1 - this.config.takeProfit);
      signal.stopPrice = entryPrice * (1 + this.config.stopLoss);
    }
    
    return signal;
  }

  // Check if signal should be closed
  checkExit(signalId, currentPrice) {
    const signal = this.activeSignals.get(signalId);
    if (!signal || signal.status !== 'ACTIVE') return null;
    
    let exitReason = null;
    let exitPrice = currentPrice;
    
    if (signal.direction === 'LONG') {
      if (currentPrice >= signal.targetPrice) {
        exitReason = 'TAKE_PROFIT';
      } else if (currentPrice <= signal.stopPrice) {
        exitReason = 'STOP_LOSS';
      }
    } else {
      if (currentPrice <= signal.targetPrice) {
        exitReason = 'TAKE_PROFIT';
      } else if (currentPrice >= signal.stopPrice) {
        exitReason = 'STOP_LOSS';
      }
    }
    
    // Check for sentiment reversal (early exit)
    // In production: check if sentiment flipped
    
    if (exitReason) {
      signal.status = 'CLOSED';
      signal.exitPrice = exitPrice;
      signal.exitReason = exitReason;
      signal.exitTime = Date.now();
      signal.pnl = this.calculatePnL(signal);
      
      this.activeSignals.delete(signalId);
      return signal;
    }
    
    return null;
  }

  // Calculate P&L for closed signal
  calculatePnL(signal) {
    if (!signal.exitPrice || !signal.entryPrice) return 0;
    
    const priceDiff = signal.direction === 'LONG' 
      ? signal.exitPrice - signal.entryPrice
      : signal.entryPrice - signal.exitPrice;
    
    return priceDiff / signal.entryPrice;
  }

  // Get performance metrics
  getMetrics() {
    const closed = this.signalHistory.filter(s => s.status === 'CLOSED');
    const winning = closed.filter(s => s.pnl > 0);
    const losing = closed.filter(s => s.pnl <= 0);
    
    const winRate = closed.length > 0 ? winning.length / closed.length : 0;
    const avgWin = winning.length > 0 
      ? winning.reduce((a, s) => a + s.pnl, 0) / winning.length 
      : 0;
    const avgLoss = losing.length > 0
      ? losing.reduce((a, s) => a + s.pnl, 0) / losing.length
      : 0;
    
    const profitFactor = avgLoss !== 0 
      ? (winRate * avgWin) / ((1 - winRate) * Math.abs(avgLoss))
      : 0;
    
    return {
      totalSignals: this.signalHistory.length,
      activeSignals: this.activeSignals.size,
      closedSignals: closed.length,
      winningTrades: winning.length,
      losingTrades: losing.length,
      winRate,
      avgWin,
      avgLoss,
      profitFactor,
      totalPnL: closed.reduce((a, s) => a + s.pnl, 0)
    };
  }

  // Get current active signals
  getActiveSignals() {
    return Array.from(this.activeSignals.values());
  }

  // Get signal history
  getHistory(limit = 100) {
    return this.signalHistory.slice(-limit);
  }
}

module.exports = SignalEngine;
