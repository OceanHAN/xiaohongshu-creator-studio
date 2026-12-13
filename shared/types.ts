export type TextProviderType = 'agy-cli' | 'codex-cli' | 'gemini' | 'openai';
export type ImageProviderType = 'agy-cli' | 'gemini' | 'openai';

export interface ModelEndpointConfig {
  provider: TextProviderType;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface ImageEndpointConfig {
  provider: ImageProviderType;
  apiKey: string;
  reuseTextKey: boolean;
  baseUrl: string;
  model: string;
  aspectRatio: '3:4' | '1:1' | '4:5' | '9:16';
  imageSize: '1K' | '2K';
}

export interface PublishChannelConfig {
  mcpEnabled: boolean;
  mcpEndpoint: string;
  requireManualReview: boolean;
  defaultVisibility: 'public' | 'private';
}

export interface AppConfig {
  text: ModelEndpointConfig;
  image: ImageEndpointConfig;
  publish: PublishChannelConfig;
  updatedAt: string;
}

export interface CreatorNoteSample {
  id: string;
  title: string;
  content: string;
  tags: string[];
  likes: number;
  collects: number;
  comments: number;
  publishedAt: string;
  coverStyleNote?: string;
  sourceUrl?: string;
}

export interface StyleDNA {
  inferredNiche?: string;
  inferredPostingFrequency?: string;
  summary: string;
  persona: string;
  toneKeywords: string[];
  signaturePhrases: string[];
  hookPatterns: string[];
  structureFormula: string[];
  cadenceProfile: {
    avgTitleLength: number;
    avgParagraphs: number;
    emojiDensity: '克制' | '适中' | '丰富';
    ctaStyle: string;
  };
  visualGuideline: {
    coverType: string;
    palette: string[];
    compositionRules: string[];
    typographyFeel: string;
  };
  postingHabits: string;
  upgradeOpportunities: string[];
  analyzedAt: string;
}

export interface CreatorProfile {
  id: string;
  name: string;
  handle: string;
  niche: string;
  profileUrl: string;
  avatarInitial: string;
  avatarHue: number;
  followers: number;
  avgLikes: number;
  postingFrequency: string;
  notes: CreatorNoteSample[];
  styleDNA: StyleDNA | null;
  isTemplate?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SlideAsset {
  id: string;
  index: number;
  role: 'cover' | 'content' | 'summary';
  headline: string;
  subheadline: string;
  bullets: string[];
  imagePrompt: string;
  template: 'editorial-cover' | 'checklist-card' | 'comparison-card' | 'quote-card';
  accentColor: string;
  generatedImageUrl: string | null;
  overlayMode: 'card-only' | 'ai-photo-clean' | 'ai-photo-with-type';
  status: 'idle' | 'generating' | 'ready' | 'error';
  errorMessage?: string;
}

export interface OriginalityMatch {
  sampleNoteId: string;
  sampleTitle: string;
  ngramSimilarity: number;
  longestCommonPhrase: string;
}

export interface OriginalityReport {
  originalityScore: number; // 0-100, higher is more original
  maxSimilarity: number; // 0-100
  verdict: 'safe' | 'review' | 'risk';
  flaggedPhrases: string[];
  matches: OriginalityMatch[];
  checkedAt: string;
}

export interface NoteDraft {
  id: string;
  creatorId: string;
  creatorName: string;
  topic: string;
  angle: string;
  upgradeStrategies: string[];
  selectedTitleIndex: number;
  titleCandidates: Array<{
    title: string;
    hookType: string;
    rationale: string;
  }>;
  body: string;
  tags: string[];
  upgradeHighlights: string[];
  slides: SlideAsset[];
  originality: OriginalityReport;
  status: 'draft' | 'visual-ready' | 'published';
  publishedAt?: string;
  publishLog?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TopicSuggestion {
  topic: string;
  angle: string;
  whyBetterThanCreator: string;
  suggestedHook: string;
}
