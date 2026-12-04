export type StudioMode =
  | 'generate-image'
  | 'edit-image'
  | 'generate-video'
  | 'edit-video'
  | 'extend-video';

export type ProviderId =
  | 'auto'
  | 'openrouter'
  | 'kling'
  | 'free-action'
  | 'gemini'
  | 'pollinations';

export type ConcreteProviderId = Exclude<ProviderId, 'auto'>;

export type ModelTier = 'standard' | 'pro';

export type AspectRatio =
  | '1:1'
  | '16:9'
  | '9:16'
  | '3:4'
  | '4:3'
  | '1:4'
  | '1:8'
  | '4:1'
  | '8:1';

export type ImageSize = '1K' | '2K' | '4K';

export type VideoResolution = '360p' | '720p' | '1080p' | '4k';

export type QuickRetouchAction =
  | 'sharpen-hd'
  | 'brighten'
  | 'contrast'
  | 'grayscale'
  | 'mirror';

export interface MediaInputPayload {
  data: string; // raw base64 without data URI prefix
  mimeType: string;
  name?: string;
}

export interface ProviderStatusInfo {
  id: ConcreteProviderId;
  label: string;
  alias: string;
  configured: boolean;
  envVars: string[];
  capabilities: {
    image: boolean;
    imageEdit: boolean;
    video: boolean;
    videoEdit: boolean;
    videoExtend: boolean;
  };
  note: string;
}

export interface ProviderAttempt {
  provider: string;
  model?: string;
  status: 'success' | 'failed' | 'skipped';
  statusCode?: number;
  errorCode?: string;
  message: string;
  durationMs?: number;
}

export interface StudioJobRequest {
  mode: StudioMode;
  provider: ProviderId;
  modelTier?: ModelTier;
  prompt: string;
  aspectRatio?: AspectRatio;
  imageSize?: ImageSize;
  useGoogleSearch?: boolean;
  videoResolution?: VideoResolution;
  durationSec?: number;
  sourceImage?: MediaInputPayload | null;
  referenceImages?: MediaInputPayload[];
  sourceVideo?: MediaInputPayload | null;
  previousInteractionId?: string;
  editBeforeAnimate?: boolean;
}

export interface StudioAssetResult {
  id: string;
  mode: StudioMode;
  mediaType: 'image' | 'video';
  dataUrl: string;
  mimeType: string;
  prompt: string;
  providerUsed: string;
  modelUsed: string;
  width?: number;
  height?: number;
  durationSec?: number;
  resolution?: string;
  interactionId?: string;
  captionText?: string;
  fallbackNotice?: string;
  durationMs: number;
  attempts: ProviderAttempt[];
  createdAt: number;
}

export interface StudioStructuredError {
  provider: string;
  statusCode: number;
  errorCode: string;
  message: string;
  hint: string;
  attempts: ProviderAttempt[];
}
