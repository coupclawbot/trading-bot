// WSB Narrative Lifecycle Classifier
// Identifies which phase of the emotional cycle a ticker is in

class CycleClassifier {
  constructor() {
    this.phases = ['STEALTH', 'FORMATION', 'EUPHORIA', 'PEAK', 'DENIAL', 'DEPRESSION'];
  }

  // Analyze posts and classify lifecycle phase
  classifyPhase(posts, ticker) {
    const tickerPosts = posts.filter(p => p.tickers?.includes(ticker));
    if (tickerPosts.length === 0) return { phase: 'NONE', confidence: 0 };
    
    // Extract features
    const features = this.extractFeatures(tickerPosts);
    
    // Score each phase
    const phaseScores = {
      STEALTH: this.scoreStealth(features),
      FORMATION: this.scoreFormation(features),
      EUPHORIA: this.scoreEuphoria(features),
      PEAK: this.scorePeak(features),
      DENIAL: this.scoreDenial(features),
      DEPRESSION: this.scoreDepression(features)
    };
    
    // Find highest scoring phase
    const sorted = Object.entries(phaseScores).sort((a, b) => b[1] - a[1]);
    const [phase, score] = sorted[0];
    
    return {
      phase,
      confidence: score,
      features,
      allScores: phaseScores,
      recommendation: this.getRecommendation(phase)
    };
  }

  extractFeatures(posts) {
    const text = posts.map(p => `${p.title} ${p.body || ''}`).join(' ').toLowerCase();
    const words = text.split(/\s+/);
    
    return {
      // Volume metrics
      totalPosts: posts.length,
      velocityPerHour: posts.length / 24, // Assuming 24h of data
      
      // Sentiment indicators
      euphoriaWords: this.countWords(text, ['moon', 'rocket', 'tendies', 'lambo', 'guaranteed', 'cant lose', 'free money']),
      uncertaintyWords: this.countWords(text, ['maybe', 'could be', 'risk', 'small position', 'what if']),
      fearWords: this.countWords(text, ['manipulation', 'shorts', 'crime', 'rigged']),
      depressionWords: this.countWords(text, ['lesson learned', 'down', 'loss', 'mistake', 'should have']),
      
      // Behavioral markers
      yoloMentions: this.countWords(text, ['yolo', 'all in', 'life savings']),
      ddMentions: this.countWords(text, ['dd', 'due diligence', 'research', 'analysis']),
      coordLanguage: this.countWords(text, ['we', 'apes', 'together', 'community', 'diamond hands']),
      
      // Quality metrics
      avgUpvotes: posts.reduce((a, p) => a + (p.upvotes || 0), 0) / posts.length,
      avgComments: posts.reduce((a, p) => a + (p.comments || 0), 0) / posts.length,
      
      // Engagement ratio (indicator of crowd excitement)
      totalEngagement: posts.reduce((a, p) => a + (p.upvotes || 0) + (p.comments || 0), 0),
      
      // Time spread (velocity of new posts)
      timestamps = posts.map(p => p.timestamp).sort((a, b) => a - b),
      recentPosts = timestamps.filter(t => Date.now() - t < 3600000).length, // Last hour
      oldPosts = timestamps.filter(t => Date.now() - t > 86400000).length, // Older than 24h
      
      // Certainty language
      certaintyWords: this.countWords(text, ['100%', 'guaranteed', 'certainly', 'definitely', 'will']),
      hedgeWords: this.countWords(text, ['maybe', 'possibly', 'might', 'could'])
    };
  }

  countWords(text, wordList) {
    return wordList.reduce((count, word) => {
      const regex = new RegExp(word, 'gi');
      const matches = text.match(regex);
      return count + (matches ? matches.length : 0);
    }, 0);
  }

  // Phase scoring functions
  scoreStealth(features) {
    let score = 0;
    
    // Low post count but high quality
    if (features.totalPosts >= 2 && features.totalPosts <= 8) score += 0.3;
    
    // Research-focused language
    if (features.ddMentions >= 1) score += 0.3;
    
    // Uncertainty/humble language
    if (features.uncertaintyWords >= 2) score += 0.2;
    
    // Low coordination language (individual thinking)
    if (features.coordLanguage < 2) score += 0.2;
    
    // Low euphoria
    if (features.euphoriaWords === 0) score += 0.2;
    
    // Moderate engagement (not viral yet)
    if (features.avgUpvotes < 500) score += 0.2;
    
    return Math.min(1, score);
  }

  scoreFormation(features) {
    let score = 0;
    
    // Growing post count
    if (features.totalPosts >= 5 && features.totalPosts <= 20) score += 0.3;
    
    // Mix of DD and excitement
    if (features.ddMentions >= 1 && features.euphoriaWords >= 1) score += 0.3;
    
    // Moderate coordination
    if (features.coordLanguage >= 2 && features.coordLanguage < 8) score += 0.2;
    
    // Increasing velocity
    if (features.velocityPerHour >= 0.5 && features.velocityPerHour < 2) score += 0.2;
    
    // Good engagement building
    if (features.avgUpvotes >= 500 && features.avgUpvotes < 2000) score += 0.2;
    
    return Math.min(1, score);
  }

  scoreEuphoria(features) {
    let score = 0;
    
    // High euphoria language
    if (features.euphoriaWords >= 5) score += 0.4;
    
    // Many posts, high velocity
    if (features.totalPosts > 15) score += 0.2;
    if (features.velocityPerHour >= 2) score += 0.2;
    
    // Strong coordination
    if (features.coordLanguage >= 8) score += 0.2;
    
    // YOLO mentions
    if (features.yoloMentions >= 2) score += 0.2;
    
    // Certainty language
    if (features.certaintyWords >= 3) score += 0.2;
    
    // High engagement
    if (features.avgUpvotes >= 2000) score += 0.2;
    
    // Low research, high emotion
    if (features.ddMentions < features.euphoriaWords) score += 0.2;
    
    return Math.min(1, score);
  }

  scorePeak(features) {
    let score = 0;
    
    // Extreme engagement
    if (features.avgUpvotes >= 5000) score += 0.3;
    
    // High post volume (saturation)
    if (features.totalPosts > 30) score += 0.2;
    
    // Peak euphoria with some doubt creeping in
    if (features.euphoriaWords >= 8) score += 0.2;
    if (features.fearWords >= 1) score += 0.1; // Early manipulation claims
    
    // High certainty
    if (features.certaintyWords >= 5) score += 0.2;
    
    // Very high coordination
    if (features.coordLanguage >= 15) score += 0.2;
    
    // Engagement plateau (not growing)
    if (features.recentPosts < features.oldPosts * 0.3) score += 0.2;
    
    return Math.min(1, score);
  }

  scoreDenial(features) {
    let score = 0;
    
    // Price action not matching expectations
    if (features.fearWords >= 3) score += 0.3;
    
    // Still euphoric but defensive
    if (features.euphoriaWords >= 3) score += 0.2;
    if (features.fearWords >= 2) score += 0.2;
    
    // Blame language
    if (this.countWords(features.text?.fearWords > 0 ? 'manipulation shorts crime rigged' : '', ['manipulation', 'shorts', 'crime', 'rigged']) > 0) score += 0.3;
    
    // "Just a dip" language
    if (this.countWords(features.text || '', ['just a dip', 'buying the dip', 'discount', 'sale']) >= 1) score += 0.2;
    
    // Decreasing velocity but still posting
    if (features.velocityPerHour < 1 && features.totalPosts > 20) score += 0.2;
    
    return Math.min(1, score);
  }

  scoreDepression(features) {
    let score = 0;
    
    // Loss language
    if (features.depressionWords >= 3) score += 0.4;
    
    // Self-blame
    if (this.countWords(features.text || '', ['my fault', 'my mistake', 'lesson learned', 'should have sold']) >= 2) score += 0.3;
    
    // Low engagement (nobody cares anymore)
    if (features.avgUpvotes < 100) score += 0.2;
    
    // Low velocity (story over)
    if (features.velocityPerHour < 0.2) score += 0.2;
    
    // Uncertainty returns
    if (features.uncertaintyWords > features.certaintyWords) score += 0.2;
    
    return Math.min(1, score);
  }

  getRecommendation(phase) {
    const recommendations = {
      'STEALTH': { action: 'RESEARCH', reason: 'Early, high-quality analysis. Investigate thesis.' },
      'FORMATION': { action: 'WATCH', reason: 'Narrative building. Prepare for entry if thesis validates.' },
      'EUPHORIA': { action: 'CAUTION', reason: 'Crowd FOMO. Risk elevated. Consider scaling out if in position.' },
      'PEAK': { action: 'EXIT', reason: 'Maximum bullishness. Distribution likely. Close positions.' },
      'DENIAL': { action: 'AVOID', reason: 'Story failing but crowd holding. Not a dip, it's a decline.' },
      'DEPRESSION': { action: 'REVISIT', reason: 'Capitulation complete. Reassess for next cycle entry.' },
      'NONE': { action: 'IGNORE', reason: 'Insufficient data' }
    };
    
    return recommendations[phase];
  }

  // Track phase transitions
  trackPhaseTransitions(ticker, history) {
    const transitions = [];
    
    for (let i = 1; i < history.length; i++) {
      const prev = history[i - 1];
      const curr = history[i];
      
      if (prev.phase !== curr.phase) {
        transitions.push({
          timestamp: curr.timestamp,
          from: prev.phase,
          to: curr.phase,
          ticker
        });
      }
    }
    
    return transitions;
  }

  // Predict next likely phase
  predictNextPhase(currentPhase, velocity) {
    const transitions = {
      'STEALTH': { likely: 'FORMATION', if: velocity > 1 },
      'FORMATION': { likely: 'EUPHORIA', if: velocity > 2 },
      'EUPHORIA': { likely: 'PEAK', if: velocity > 4 },
      'PEAK': { likely: 'DENIAL', if: velocity < 2 },
      'DENIAL': { likely: 'DEPRESSION', if: velocity < 0.5 },
      'DEPRESSION': { likely: 'STEALTH', if: 'new catalyst' }
    };
    
    const transition = transitions[currentPhase];
    if (!transition) return { prediction: 'UNKNOWN', confidence: 0 };
    
    const prediction = transition.likely;
    const confidence = transition.if === true || 
                      (typeof transition.if === 'number' && velocity >= transition.if) ? 0.7 : 0.3;
    
    return { prediction, confidence };
  }
}

module.exports = CycleClassifier;
