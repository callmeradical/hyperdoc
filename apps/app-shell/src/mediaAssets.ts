const SUPPORTED_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp']);
const MIME_TO_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp'
};

export const SUPPORTED_IMAGE_TYPES_DESCRIPTION = 'PNG, JPEG, GIF, WEBP, SVG, or BMP';

export interface ImageAssetPlanInput {
  documentPath: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface AcceptedImageAssetPlan {
  status: 'accepted';
  repoAssetPath: string;
  markdownPath: string;
  altText: string;
}

export interface RejectedImageAssetPlan {
  status: 'rejected';
  message: string;
}

export type ImageAssetPlan = AcceptedImageAssetPlan | RejectedImageAssetPlan;

function normalizeRepositoryPath(pathValue: string): string {
  const segments = pathValue
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);

  const safeSegments: string[] = [];

  for (const segment of segments) {
    if (segment === '.') {
      continue;
    }

    if (segment === '..') {
      throw new Error('Document path must be repository-relative.');
    }

    safeSegments.push(segment);
  }

  if (safeSegments.length === 0) {
    throw new Error('Document path cannot be empty.');
  }

  return safeSegments.join('/');
}

function splitFileName(fileName: string): { baseName: string; extension: string } {
  const normalizedName = fileName.replace(/\\/g, '/').split('/').pop()?.trim() ?? '';
  if (!normalizedName) {
    return {
      baseName: 'image',
      extension: ''
    };
  }

  const extensionSeparatorIndex = normalizedName.lastIndexOf('.');
  if (extensionSeparatorIndex <= 0 || extensionSeparatorIndex === normalizedName.length - 1) {
    return {
      baseName: normalizedName,
      extension: ''
    };
  }

  return {
    baseName: normalizedName.slice(0, extensionSeparatorIndex),
    extension: normalizedName.slice(extensionSeparatorIndex + 1).toLowerCase()
  };
}

function sanitizePathSegment(value: string, fallback = 'asset'): string {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');

  return normalized || fallback;
}

function computeContentHash(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;

  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, '0');
}

function deriveFileExtension(input: { mimeType: string; extensionFromName: string }): string | null {
  const normalizedMimeType = input.mimeType.trim().toLowerCase();
  const normalizedExtension = input.extensionFromName.trim().toLowerCase();

  if (normalizedMimeType in MIME_TO_EXTENSION) {
    return MIME_TO_EXTENSION[normalizedMimeType];
  }

  if (SUPPORTED_IMAGE_EXTENSIONS.has(normalizedExtension)) {
    return normalizedExtension;
  }

  return null;
}

function relativePath(fromDirectory: string, toPath: string): string {
  const fromSegments = fromDirectory.length > 0 ? fromDirectory.split('/') : [];
  const toSegments = toPath.split('/');

  let commonPrefixLength = 0;
  while (
    commonPrefixLength < fromSegments.length &&
    commonPrefixLength < toSegments.length &&
    fromSegments[commonPrefixLength] === toSegments[commonPrefixLength]
  ) {
    commonPrefixLength += 1;
  }

  const upSegments = new Array(fromSegments.length - commonPrefixLength).fill('..');
  const downSegments = toSegments.slice(commonPrefixLength);

  return [...upSegments, ...downSegments].join('/');
}

export function planImageAsset(input: ImageAssetPlanInput): ImageAssetPlan {
  if (input.bytes.length === 0) {
    return {
      status: 'rejected',
      message: 'Cannot insert an empty image file.'
    };
  }

  const { baseName, extension } = splitFileName(input.fileName);
  const resolvedExtension = deriveFileExtension({
    mimeType: input.mimeType,
    extensionFromName: extension
  });

  if (!resolvedExtension) {
    const fileLabel = input.fileName.trim() || 'clipboard-item';
    return {
      status: 'rejected',
      message: `Unsupported file type "${fileLabel}". rorschach.md accepts only ${SUPPORTED_IMAGE_TYPES_DESCRIPTION} images for paste and drop.`
    };
  }

  const normalizedDocumentPath = normalizeRepositoryPath(input.documentPath);
  const documentSegments = normalizedDocumentPath.split('/');
  const documentFileName = documentSegments.pop() ?? 'document.md';
  const documentDirectory = documentSegments.join('/');

  const documentStem = sanitizePathSegment(documentFileName.replace(/\.[^.]+$/, ''), 'document');
  const sanitizedBaseName = sanitizePathSegment(baseName, 'image');
  const contentHash = computeContentHash(input.bytes);

  const assetDirectory = documentDirectory
    ? `${documentDirectory}/.rorschach-assets/${documentStem}`
    : `.rorschach-assets/${documentStem}`;
  const assetFileName = `${sanitizedBaseName}-${contentHash}.${resolvedExtension}`;
  const repoAssetPath = `${assetDirectory}/${assetFileName}`;

  return {
    status: 'accepted',
    repoAssetPath,
    markdownPath: relativePath(documentDirectory, repoAssetPath),
    altText: baseName.trim() || 'image'
  };
}
