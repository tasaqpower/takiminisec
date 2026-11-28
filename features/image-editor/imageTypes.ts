export interface PdfDetectedImage {
  id: string;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity?: number;
  dataUrl?: string;
  previewUrl?: string;
  format?: "png" | "jpeg";
  name?: string;
  originalBounds: { left: number; bottom: number; right: number; top: number };
  originalViewport: { x: number; y: number; w: number; h: number };
  objectRef?: string | number;
  imageIndex: number;
  pixelWidth: number;
  pixelHeight: number;
  matrix: number[];
  isMovable: boolean;
  parentFormRef?: string | number;
  isPlaceholder?: boolean;
  pixelExtractionFailed?: boolean;
  contentHash?: string;
}

export interface PdfImageItem {
  id: string;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  dataUrl: string;
  format: "png" | "jpeg";
  isOriginal?: boolean;
  name?: string;
  isModified?: boolean;
  deleted?: boolean;
  zIndex?: number;
  locked?: boolean;
  hidden?: boolean;
  flipH?: boolean;
  flipV?: boolean;
  originalBounds?: { left: number; bottom: number; right: number; top: number };
  originalViewport?: { x: number; y: number; w: number; h: number };
  previewUrl?: string;
  objectRef?: string | number;
  imageIndex?: number;
  pixelWidth?: number;
  pixelHeight?: number;
  matrix?: number[];
  isMovable?: boolean;
  parentFormRef?: string | number;
  isPlaceholder?: boolean;
  pixelExtractionFailed?: boolean;
  contentHash?: string;
}

export type PdfImageEdit = PdfImageItem;

