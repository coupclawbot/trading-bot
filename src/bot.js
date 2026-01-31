// WSB Sentiment Trading Bot - Main Controller
// Wires together Reddit streamer, signal engine, and paper trader

const RedditStreamer = require('./data/redditStreamer');
const SignalEngine = require('./engine/signalEngine');
const PaperTrader = require('./trading/paperTrader');

class WSBTradingBot {
  constructor(config = {}) {
    this.config = {
      initialCapital: config.initialCapital || 100000,
      checkInterval: config.checkInterval || 60000, // 1 minute
      ...config
    };
    
    this.streamer = new RedditStreamer();
    this.engine = new SignalEngine(config.signalEngine);
    this.trader = new PaperTrader(this.config.initialCapital);
    
    this.isRunning = false;
    this.mockPrices = this.initializeMockPrices();
  }

  initializeMockPrices() {
    // Mock prices for development (replace with real market data API)
    return {
      'GME': 45.50,
      'TSLA': 242.30,
      'AMD': 168.90,
      'NVDA': 875.20,
      'AAPL': 192.80,
      'MSFT': 415.60,
      'AMC': 12.40,
      'PLTR': 23.15,
      'COIN': 178.90,
      'HOOD': 18.75
    };
  }

  // Simulate price movements
  updateMockPrices() {
    for (const ticker of Object.keys(this.mockPrices)) {
      const volatility = 0.02; // 2% max move per tick
      const change = 1 + (Math.random() * volatility * 2 - volatility);
      this.mockPrices[ticker] *= change;
    }
  }

  async start() {
    if (this.isRunning) return;
    this.isRunning = true;
    
    console.log('🦞 WSB Sentiment Trading Bot Starting...');
    console.log(`Initial Capital: $${this.config.initialCapital.toLocaleString()}`);
    console.log('----------------------------------------\n');

    // Set up event handlers
    this.streamer.on('signal', (signal) => this.handleRedditSignal(signal));
    this.streamer.on('summary', (summary) => this.handleSummary(summary));
    this.streamer.on('error', (error) => console.error('Streamer error:', error));

    // Start Reddit streamer
    this.streamer.start();

    // Main trading loop
    this.tradingLoop = setInterval(() => {
      this.runTradingCycle();
    }, this.config.checkInterval);

    console.log('Bot is running. Press Ctrl+C to stop.\n');
  }

  async handleRedditSignal(redditSignal) {
    console.log(`📊 Reddit Signal: ${redditSignal.ticker}`);
    console.log(`   Sentiment: ${redditSignal.sentiment.current.score.toFixed(2)}`);
    console.log(`   Velocity: ${redditSignal.velocity.acceleration.toFixed(2)}x`);
    console.log(`   Quality: ${(redditSignal.quality * 100).toFixed(0)}%`);

    // Generate trading signal
    const signal = this.engine.generateSignal(redditSignal);
    
    if (signal) {
      console.log(`\n🎯 TRADING SIGNAL GENERATED!`);
      console.log(`   Ticker: ${signal.ticker}`);
      console.log(`   Direction: ${signal.direction}`);
      console.log(`   Score: ${(signal.score * 100).toFixed(1)}%`);
      console.log(`   Position Size: ${(signal.positionSize * 100).toFixed(1)}%\n`);

      // Execute if we don't already have a position
      const existingPosition = this.trader.positions.get(signal.ticker);
      if (!existingPosition && signal.direction === 'LONG') {
        const price = this.mockPrices[signal.ticker];
        const result = this.trader.executeSignal(signal, price);
        
        if (result.success) {
          console.log(`✅ EXECUTED: Bought ${result.trade.shares} shares of ${signal.ticker} at $${result.trade.price.toFixed(2)}`);
          this.engine.executeSignal(signal.id, price);
        } else {
          console.log(`❌ Execution failed: ${result.error}`);
        }
      }
    }
  }

  handleSummary(summary) {
    console.log(`\n📈 Hourly Summary (${new Date(summary.timestamp).toLocaleTimeString()})`);
    console.log(`   Signals: ${summary.signalsCount}`);
    console.log(`   Top Tickers: ${summary.topTickers.slice(0, 5).map(t => t.ticker).join(', ')}`);
  }

  runTradingCycle() {
    // Update mock prices
    this.updateMockPrices();

    // Check exits for active signals
    const activeSignals = this.engine.getActiveSignals();
    
    for (const signal of activeSignals) {
      const currentPrice = this.mockPrices[signal.ticker];
      if (!currentPrice) continue;

      const closed = this.engine.checkExit(signal.id, currentPrice);
      
      if (closed) {
        // Close the position
        const position = this.trader.positions.get(signal.ticker);
        if (position) {
          const result = this.trader.sell(signal.ticker, position.shares, currentPrice);
          
          if (result.success) {
            console.log(`\n🔒 CLOSED: ${signal.ticker}`);
            console.log(`   Reason: ${closed.exitReason}`);
            console.log(`   P&L: ${(result.trade.pnlPercent * 100).toFixed(2)}%`);
            console.log(`   ($${result.trade.pnl.toFixed(2)})\n`);
          }
        }
      }
    }

    // Update equity curve
    this.trader.updateEquity(this.mockPrices);

    // Print status every 5 cycles (5 minutes)
    if (this.trader.equityHistory.length % 5 === 0) {
      this.printStatus();
    }
  }

  printStatus() {
    const portfolio = this.trader.getPortfolioValue(this.mockPrices);
    const report = this.trader.getReport();
    
    console.log(`\n💼 PORTFOLIO STATUS`);
    console.log(`   Cash: $${portfolio.cash.toLocaleString()}`);
    console.log(`   Positions: $${portfolio.positionsValue.toLocaleString()}`);
    console.log(`   Total: $${portfolio.total.toLocaleString()}`);
    console.log(`   P&L: ${portfolio.pnlPercent >= 0 ? '+' : ''}${(portfolio.pnlPercent * 100).toFixed(2)}%`);
    console.log(`   Trades: ${report.totalTrades} (Win Rate: ${(report.winRate * 100).toFixed(1)}%)`);
    console.log(`   Active Positions: ${this.trader.positions.size}\n`);
  }

  getFinalReport() {
    return this.trader.getReport();
  }

  stop() {
    this.isRunning = false;
    this.streamer.stop();
    clearInterval(this.tradingLoop);
    
    console.log('\n🏁 BOT STOPPED');
    console.log('=====================================');
    const report = this.getFinalReport();
    console.log(`Final P&L: ${report.totalReturn >= 0 ? '+' : ''}$${report.totalReturn.toFixed(2)} (${(report.totalReturnPercent * 100).toFixed(2)}%)`);
    console.log(`Win Rate: ${(report.winRate * 100).toFixed(1)}%`);
    console.log(`Profit Factor: ${report.profitFactor.toFixed(2)}`);
    console.log(`Max Drawdown: ${(report.maxDrawdown * 100).toFixed(2)}%`);
    console.log(`Total Trades: ${report.totalTrades}`);
    console.log('=====================================\n');
  }
}

module.exports = WSBTradingBot;
