// Paper Trading Module
// Simulates trades without real money, tracks P&L

class PaperTrader {
  constructor(initialCapital = 100000) {
    this.initialCapital = initialCapital;
    this.cash = initialCapital;
    this.positions = new Map(); // ticker -> position
    this.tradeHistory = [];
    this.equityHistory = []; // For charting
    this.startTime = Date.now();
    
    // Trading fees (Alpaca-like)
    this.commission = 0; // Free trades
    this.slippage = 0.001; // 0.1% slippage simulation
  }

  // Get current portfolio value
  getPortfolioValue(currentPrices) {
    let positionsValue = 0;
    
    for (const [ticker, position] of this.positions) {
      const currentPrice = currentPrices[ticker];
      if (currentPrice) {
        positionsValue += position.shares * currentPrice;
      }
    }
    
    return {
      cash: this.cash,
      positionsValue,
      total: this.cash + positionsValue,
      pnl: (this.cash + positionsValue) - this.initialCapital,
      pnlPercent: ((this.cash + positionsValue) - this.initialCapital) / this.initialCapital
    };
  }

  // Execute buy order
  buy(ticker, shares, price, signalId = null) {
    // Apply slippage (worse price for buyer)
    const executedPrice = price * (1 + this.slippage);
    const cost = shares * executedPrice;
    
    if (cost > this.cash) {
      return {
        success: false,
        error: 'Insufficient funds',
        available: this.cash,
        required: cost
      };
    }
    
    // Update cash
    this.cash -= cost;
    
    // Update position
    if (!this.positions.has(ticker)) {
      this.positions.set(ticker, {
        ticker,
        shares: 0,
        avgEntry: 0,
        trades: []
      });
    }
    
    const position = this.positions.get(ticker);
    const totalShares = position.shares + shares;
    const totalCost = (position.shares * position.avgEntry) + (shares * executedPrice);
    
    position.shares = totalShares;
    position.avgEntry = totalCost / totalShares;
    position.trades.push({
      type: 'BUY',
      shares,
      price: executedPrice,
      time: Date.now(),
      signalId
    });
    
    // Record trade
    const trade = {
      id: `trade_${Date.now()}`,
      ticker,
      type: 'BUY',
      shares,
      price: executedPrice,
      total: cost,
      signalId,
      time: Date.now()
    };
    
    this.tradeHistory.push(trade);
    
    return {
      success: true,
      trade,
      position: this.positions.get(ticker)
    };
  }

  // Execute sell order
  sell(ticker, shares, price, signalId = null) {
    if (!this.positions.has(ticker)) {
      return {
        success: false,
        error: 'No position in ticker'
      };
    }
    
    const position = this.positions.get(ticker);
    
    if (shares > position.shares) {
      shares = position.shares; // Sell all if trying to sell more
    }
    
    // Apply slippage (worse price for seller)
    const executedPrice = price * (1 - this.slippage);
    const proceeds = shares * executedPrice;
    
    // Update cash
    this.cash += proceeds;
    
    // Calculate P&L for this trade
    const costBasis = shares * position.avgEntry;
    const pnl = proceeds - costBasis;
    const pnlPercent = pnl / costBasis;
    
    // Update position
    position.shares -= shares;
    position.trades.push({
      type: 'SELL',
      shares,
      price: executedPrice,
      pnl,
      pnlPercent,
      time: Date.now(),
      signalId
    });
    
    // Remove position if fully closed
    if (position.shares === 0) {
      this.positions.delete(ticker);
    }
    
    // Record trade
    const trade = {
      id: `trade_${Date.now()}`,
      ticker,
      type: 'SELL',
      shares,
      price: executedPrice,
      total: proceeds,
      pnl,
      pnlPercent,
      signalId,
      time: Date.now()
    };
    
    this.tradeHistory.push(trade);
    
    return {
      success: true,
      trade,
      position: position.shares > 0 ? position : null
    };
  }

  // Execute market order based on signal
  executeSignal(signal, currentPrice) {
    const portfolio = this.getPortfolioValue({ [signal.ticker]: currentPrice });
    const positionValue = portfolio.positionsValue * signal.positionSize;
    const shares = Math.floor(positionValue / currentPrice);
    
    if (signal.direction === 'LONG') {
      return this.buy(signal.ticker, shares, currentPrice, signal.id);
    } else {
      // For short selling, we'd need margin - simulate via inverse ETF for now
      // Or just note the trade without execution
      return {
        success: false,
        error: 'Short selling not supported in paper trading',
        note: 'Signal recorded for tracking'
      };
    }
  }

  // Close all positions
  closeAll(currentPrices) {
    const results = [];
    
    for (const [ticker, position] of this.positions) {
      const price = currentPrices[ticker];
      if (price) {
        const result = this.sell(ticker, position.shares, price);
        results.push(result);
      }
    }
    
    return results;
  }

  // Update equity curve
  updateEquity(currentPrices) {
    const portfolio = this.getPortfolioValue(currentPrices);
    
    this.equityHistory.push({
      timestamp: Date.now(),
      cash: portfolio.cash,
      positionsValue: portfolio.positionsValue,
      total: portfolio.total,
      pnl: portfolio.pnl,
      pnlPercent: portfolio.pnlPercent
    });
    
    return portfolio;
  }

  // Get performance report
  getReport() {
    const portfolio = this.getPortfolioValue({}); // Empty because we need to pass prices
    
    const winningTrades = this.tradeHistory.filter(t => t.pnl > 0);
    const losingTrades = this.tradeHistory.filter(t => t.pnl < 0);
    
    const totalTrades = this.tradeHistory.length;
    const winRate = totalTrades > 0 ? winningTrades.length / totalTrades : 0;
    
    const grossProfit = winningTrades.reduce((a, t) => a + t.pnl, 0);
    const grossLoss = Math.abs(losingTrades.reduce((a, t) => a + t.pnl, 0));
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : 0;
    
    const avgWin = winningTrades.length > 0 ? grossProfit / winningTrades.length : 0;
    const avgLoss = losingTrades.length > 0 ? grossLoss / losingTrades.length : 0;
    
    // Calculate max drawdown
    let maxDrawdown = 0;
    let peak = this.initialCapital;
    
    for (const equity of this.equityHistory) {
      if (equity.total > peak) {
        peak = equity.total;
      }
      const drawdown = (peak - equity.total) / peak;
      if (drawdown > maxDrawdown) {
        maxDrawdown = drawdown;
      }
    }
    
    return {
      initialCapital: this.initialCapital,
      currentCash: this.cash,
      totalTrades,
      winningTrades: winningTrades.length,
      losingTrades: losingTrades.length,
      winRate,
      profitFactor,
      avgWin,
      avgLoss,
      maxDrawdown,
      totalReturn: portfolio.total - this.initialCapital,
      totalReturnPercent: (portfolio.total - this.initialCapital) / this.initialCapital,
      sharpeRatio: this.calculateSharpe(),
      activePositions: this.positions.size,
      daysRunning: (Date.now() - this.startTime) / (1000 * 60 * 60 * 24)
    };
  }

  // Calculate Sharpe ratio (simplified)
  calculateSharpe() {
    if (this.equityHistory.length < 2) return 0;
    
    const returns = [];
    for (let i = 1; i < this.equityHistory.length; i++) {
      const prev = this.equityHistory[i - 1].total;
      const curr = this.equityHistory[i].total;
      returns.push((curr - prev) / prev);
    }
    
    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((a, b) => a + Math.pow(b - avgReturn, 2), 0) / returns.length;
    const stdDev = Math.sqrt(variance);
    
    // Assume risk-free rate of 2% annually
    const riskFreeRate = 0.02 / 365; // Daily
    
    return stdDev > 0 ? (avgReturn - riskFreeRate) / stdDev : 0;
  }

  // Get open positions
  getPositions() {
    return Array.from(this.positions.values());
  }

  // Get trade history
  getTradeHistory(limit = 100) {
    return this.tradeHistory.slice(-limit);
  }

  // Get equity curve
  getEquityCurve() {
    return this.equityHistory;
  }
}

module.exports = PaperTrader;
