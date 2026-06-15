// Central type definitions for PDFcraft.

/** Crop rectangle expressed as fractions (0..1) of the un-rotated page box. */
export interface CropFrac {
  left: number;   // distance from left edge
  bottom: number; // distance from bottom edge
  right: number;  // distance from right edge
  top: number;    // distance from top edge
}

/**
 * A page in the working document. We never mutate the source PDF directly —
 * every page carries the transform intent (rotation/crop/deletion) and the
 * download engine replays these onto a fresh pdf-lib document.
 */
export interface PageModel {
  /** Stable id for drag-and-drop keys. */
  id: string;
  /** Index of this page inside its *source* document (0-based). */
  srcIndex: number;
  /** Which uploaded file this page came from (supports merge). */
  fileId: string;
  /** Rendered thumbnail as a data URL (lazy). */
  thumb?: string;
  /** Extra rotation applied by the user, in degrees, normalized 0/90/180/270. */
  rotation: number;
  /** Intrinsic page width/height in PDF points (un-rotated). */
  width: number;
  height: number;
  /** Optional crop, as fractions of the page box. */
  crop?: CropFrac;
  /** Marked for removal from the final output. */
  deleted: boolean;
}

export interface SourceFile {
  id: string;
  name: string;
  // Raw bytes are NOT kept on the main thread — they're transferred into the
  // pdf worker (see engine.ts) to save memory and avoid per-op copies.
}

export type ToolId = 'organize' | 'crop' | 'split' | 'compress';

export interface ToastMessage {
  id: string;
  kind: 'info' | 'success' | 'error';
  text: string;
}
